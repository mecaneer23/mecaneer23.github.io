const MAPBOX_URL = "https://api.mapbox.com/mapbox-gl-js/v3.36.0/mapbox-gl";

function loadMapbox() {
    const styles = document.createElement("link");
    styles.rel = "stylesheet";
    styles.href = MAPBOX_URL + ".css";
    const script = document.createElement("script");
    script.src = MAPBOX_URL + ".js";
    return new Promise((resolve, reject) => {
        script.onload = resolve;
        script.onerror = () => reject(new Error("Mapbox failed to load"));
        document.head.append(styles, script);
    });
}

function renderWindowView() {
    // Optional overrides for testing: ?lat=40.7&lng=-74&preset=night&bearing=90&height=1.7&setback=10&nosnap
    const params = new URLSearchParams(window.location.search);
    const CAPTURE_FOV = 60; // vertical degrees; Mapbox's default is 36.87 and it allows at most 60
    // Shots that together cover what you can see through the office window from anywhere in the room,
    // all from the same spot. Bearings are relative to the facing direction; fov is vertical degrees.
    // Mapbox can't aim higher than pitch 85, so the "up" shot instead widens the view past Mapbox's usual
    // 60-degree limit and moves the image's center down to near its bottom edge (top padding), which aims
    // most of the frame upward: about 25 degrees down to 75 up. Above that the office fills in with sky.
    const CAPTURE_VIEWS = [
        { bearing: 0, pitch: 85, fov: 60 },   // ahead: about 35 degrees down to 25 up, 120 degrees across
        { bearing: -90, pitch: 85, fov: 60 }, // left
        { bearing: 90, pitch: 85, fov: 60 },  // right
        { bearing: 0, pitch: 40, fov: 60 },   // down: about 80 to 20 degrees down
        { bearing: 0, pitch: 85, fov: 120, padTop: 0.85, weight: 0.2 } // up (blurrier, so the others win overlaps)
    ];
    const FALLBACK = { lat: 40.758, lng: -73.9855 }; // used if geolocation is unavailable/denied

    // Get sun position (low-precision solar ephemeris, good to ~1°)
    const rad = Math.PI / 180;
    function sunPosition(date, lat, lng) {
        const d = date.getTime() / 86400000 - 10957.5; // days since J2000.0
        const g = (357.529 + 0.98560028 * d) * rad;    // mean anomaly
        const q = 280.459 + 0.98564736 * d;            // mean longitude
        const L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * rad;
        const e = (23.439 - 0.00000036 * d) * rad;     // obliquity
        const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
        const dec = Math.asin(Math.sin(e) * Math.sin(L));
        const gmst = (18.697374558 + 24.06570982441908 * d) * 15; // degrees
        let H = ((gmst + lng) * rad - ra) % (2 * Math.PI);        // hour angle
        if (H > Math.PI) H -= 2 * Math.PI;
        if (H < -Math.PI) H += 2 * Math.PI;
        const phi = lat * rad;
        const altitude = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
        const azimuth = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi)) + Math.PI;
        return { altitude: altitude / rad, azimuth: azimuth / rad, morning: H < 0 };
    }

    // Map the sun's elevation onto Mapbox Standard's light presets
    function lightPresetFor(date, lat, lng) {
        const { altitude, morning } = sunPosition(date, lat, lng);
        if (altitude < -6) return "night"; // past civil twilight
        if (altitude < -0.833) return morning ? "dawn" : "dusk"; // civil twilight: between sunset and full dark
        return "day";
    }

    const map = new mapboxgl.Map({
        accessToken: "pk.eyJ1IjoibWVjYW5lZXIyMyIsImEiOiJjbXg4MTBmeXcwNHNjMzBxM2cwa3ZwcGV2In0.FGfZfJAdZWoNgtD0xmONmA",
        container: "window-renderer",
        style: "mapbox://styles/mapbox/standard",
        config: {
            basemap: {
                lightPreset: lightPresetFor(new Date(), FALLBACK.lat, FALLBACK.lng),
                show3dObjects: true,
                showPointOfInterestLabels: false,
                showTransitLabels: false,
                showPlaceLabels: false,
                showRoadLabels: false
            }
        },
        center: [FALLBACK.lng, FALLBACK.lat],
        zoom: 1,
        pitch: 0,
        maxPitch: 85,
        interactive: false,
        attributionControl: true,
        // Mapbox won't put the camera lower than its zoom limit allows: about 16 m up at the default of 22,
        // halving with each extra level. 26 lets it reach head height.
        maxZoom: 26,
        preserveDrawingBuffer: true // needed to read the canvas back as an image
    });

    let here = null;
    let eyeCamera = null; // where the street-level camera stands and faces, once found
    let lastPreset = null;
    let styleReady = false; // isStyleLoaded() is false while tiles load, so track style.load separately

    function applyTimeOfDay() {
        const loc = here || FALLBACK;
        const now = new Date();
        const sun = sunPosition(now, loc.lat, loc.lng);
        const computed = lightPresetFor(now, loc.lat, loc.lng);
        const preset = params.get("preset") || computed;
        if (styleReady) map.setConfigProperty("basemap", "lightPreset", preset);
        if (eyeCamera && preset !== lastPreset) sendStills();
        lastPreset = preset;
        console.log(
            `[window] ${now.toLocaleString()} (${Intl.DateTimeFormat().resolvedOptions().timeZone}) | ` +
            `location ${loc.lat.toFixed(4)}, ${loc.lng.toFixed(4)}${here ? "" : " (fallback)"} | ` +
            `sun altitude ${sun.altitude.toFixed(1)}°, azimuth ${sun.azimuth.toFixed(1)}° | ` +
            `lightPreset: ${preset}${params.has("preset") ? ` (overridden; computed ${computed})` : ""}` +
            `${styleReady ? "" : " (style not ready, not applied)"}`
        );
    }

    const EYE_HEIGHT = Number(params.get("height")) || 1.7; // meters above the ground
    // How far back from the street's center line to stand: the building's front, on one side of the street
    const SETBACK = Number(params.get("setback")) || 10; // meters
    // Closer to the street's center line than this, the user's side of it can't be told reliably
    const SIDE_MIN_DISTANCE = 3; // meters
    const STREET_CLASSES = ["street", "street_limited", "primary", "secondary", "tertiary", "trunk", "service"];

    const MAX_SNAP_DISTANCE = 200; // meters

    // An invisible layer on the Streets tileset, so road geometry is loaded and can be read back
    function addRoadSource() {
        if (map.getSource("window-roads")) return;
        map.addSource("window-roads", { type: "vector", url: "mapbox://mapbox.mapbox-streets-v8" });
        map.addLayer({
            id: "window-roads",
            type: "line",
            source: "window-roads",
            "source-layer": "road",
            paint: { "line-opacity": 0 }
        });
    }

    // Wait until the map has finished loading what's in view (with a timeout so we never hang)
    function whenIdle(ms = 6000) {
        return new Promise((resolve) => {
            const timer = setTimeout(resolve, ms);
            map.once("idle", () => { clearTimeout(timer); resolve(); });
        });
    }

    const angleDiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

    // A point `meters` from { lat, lng } toward compass bearing `bearing` (fine over short distances)
    function offsetBy({ lat, lng }, bearing, meters) {
        const metersPerDegree = 111320;
        return {
            lat: lat + meters * Math.cos(bearing * rad) / metersPerDegree,
            lng: lng + meters * Math.sin(bearing * rad) / (metersPerDegree * Math.cos(lat * rad))
        };
    }

    // The user's position is usually inside a building, so step out onto the nearest street
    // and work out which way that street runs
    function nearestStreet(lat, lng) {
        const mPerDegLat = 111320, mPerDegLng = 111320 * Math.cos(lat * rad);
        const toXY = ([x, y]) => [(x - lng) * mPerDegLng, (y - lat) * mPerDegLat];

        let best = null;
        const features = map.querySourceFeatures("window-roads", { sourceLayer: "road" });
        for (const f of features) {
            const { class: cls, structure } = f.properties;
            if (!STREET_CLASSES.includes(cls) || structure === "tunnel") continue;
            const lines = f.geometry.type === "LineString" ? [f.geometry.coordinates]
                : f.geometry.type === "MultiLineString" ? f.geometry.coordinates : [];
            for (const line of lines) {
                for (let i = 1; i < line.length; i++) {
                    const [ax, ay] = toXY(line[i - 1]), [bx, by] = toXY(line[i]);
                    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
                    if (!len2) continue;
                    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)); // closest point to origin (the user)
                    const px = ax + t * dx, py = ay + t * dy;
                    const distance = Math.hypot(px, py);
                    if (distance > MAX_SNAP_DISTANCE || (best && distance >= best.distance)) continue;
                    best = {
                        lng: lng + px / mPerDegLng,
                        lat: lat + py / mPerDegLat,
                        distance,
                        roadBearing: (Math.atan2(dx, dy) / rad + 360) % 360, // compass bearing of the segment
                        fromUser: (Math.atan2(px, py) / rad + 360) % 360,    // compass bearing from the user to it
                        name: f.properties.name
                    };
                }
            }
        }
        return best;
    }

    async function lookOutside(lat, lng) {
        here = { lat, lng };
        applyTimeOfDay();

        // Away from the sun is the nicest-lit direction; used as the tiebreak between the street's two directions
        const awayFromSun = (sunPosition(new Date(), lat, lng).azimuth + 180) % 360;

        let street = null;
        if (!params.has("nosnap")) {
            // Load the area around the user so the road tiles are available
            addRoadSource();
            map.jumpTo({ center: [lng, lat], zoom: 16, pitch: 0, bearing: 0 });
            await whenIdle();
            street = nearestStreet(lat, lng);
        }
        // Look out of a building across the street, so the street runs across the view: stand on the user's
        // side of the street and face the other side. If the user is right on the street (or the location is
        // too rough to tell), face whichever side is closer to away from the sun instead.
        let bearing = awayFromSun;
        if (street) {
            const left = (street.roadBearing + 270) % 360, right = (street.roadBearing + 90) % 360;
            const target = street.distance >= SIDE_MIN_DISTANCE ? street.fromUser : awayFromSun;
            bearing = angleDiff(left, target) <= angleDiff(right, target) ? left : right;
        }
        if (params.has("bearing")) bearing = Number(params.get("bearing"));
        const eye = street ? offsetBy(street, (bearing + 180) % 360, SETBACK) : here;

        console.log(street
            ? `[window] looking across ${street.name || "an unnamed street"} (${street.distance.toFixed(0)} m from you), facing ${bearing.toFixed(0)}°`
            : `[window] no street found nearby, standing at your exact location, looking ${bearing.toFixed(0)}°`);

        // Put the eye at head height on the street
        eyeCamera = { position: mapboxgl.MercatorCoordinate.fromLngLat([eye.lng, eye.lat], EYE_HEIGHT), bearing };
        sendStills();
    }

    // Take each of CAPTURE_VIEWS once everything in it has rendered, and hand the set to the window
    let capturing = false, captureAgain = false;
    async function sendStills() {
        if (capturing) { captureAgain = true; return; } // e.g. the light changed mid-capture: go around again
        capturing = true;
        do {
            captureAgain = false;
            const views = [];
            for (const view of CAPTURE_VIEWS) {
                // Field of view and padding go first: changing either moves Mapbox's camera
                const shiftY = setProjection(view.fov, view.padTop || 0);
                if (shiftY === null) continue; // Mapbox internals changed: skip this shot
                const camera = map.getFreeCameraOptions();
                camera.position = eyeCamera.position;
                camera.setPitchBearing(view.pitch, eyeCamera.bearing + view.bearing);
                map.setFreeCameraOptions(camera);
                map.triggerRepaint();
                await whenIdle(20000);
                views.push({ ...view, fov: map.transform.fov, shiftY, image: snapshot() });
            }
            setProjection(CAPTURE_FOV, 0);
            // Send the projection too, so the office can map each direction onto the right part of each image
            const canvas = map.getCanvas();
            window.dispatchEvent(new CustomEvent("window-view", {
                detail: { views, fov: map.transform.fov, aspect: canvas.clientWidth / canvas.clientHeight }
            }));
            console.log(`[window] ${views.length} still images captured`);
        } while (captureAgain);
        capturing = false;
    }

    // Vertical field of view (degrees) and top padding (fraction of the height) for the next shot, using Mapbox
    // internals: its public setting stops at 60 degrees. Returns where the view's center lands, as a vertical
    // offset in -1..1 screen units (negative = below the middle), or null if the internals aren't there.
    function setProjection(fov, padTop) {
        const transform = map.transform;
        try {
            if (fov <= 60) transform.fov = fov;
            else if ("_fov" in transform && typeof transform._calcMatrices === "function") {
                transform._fov = fov * rad;
                transform._calcMatrices();
            } else return null;
            transform.padding = { top: Math.round(transform.height * padTop), bottom: 0, left: 0, right: 0 };
            if (Math.abs(transform.fov - fov) > 0.01) return null;
            return -2 * transform.centerOffset.y / transform.height;
        } catch (error) {
            console.warn("[window] could not set the projection", error);
            return null;
        }
    }

    // The map as a JPEG, scaled down to CSS pixels (a retina-resolution still is much bigger than needed)
    function snapshot() {
        const canvas = map.getCanvas(), still = document.createElement("canvas");
        still.width = canvas.clientWidth;
        still.height = canvas.clientHeight;
        still.getContext("2d").drawImage(canvas, 0, 0, still.width, still.height);
        return still.toDataURL("image/jpeg", 0.9);
    }

    function locate() {
        if (params.has("lat") && params.has("lng")) {
            return lookOutside(Number(params.get("lat")), Number(params.get("lng")));
        }
        if (!("geolocation" in navigator)) {
            console.error("Geolocation is not supported by this browser.");
            return lookOutside(FALLBACK.lat, FALLBACK.lng);
        }
        navigator.geolocation.getCurrentPosition(
            ({ coords }) => lookOutside(coords.latitude, coords.longitude),
            (error) => {
                console.error("Error getting location:", error.message);
                lookOutside(FALLBACK.lat, FALLBACK.lng);
            },
            { enableHighAccuracy: true, timeout: 8000, maximumAge: 600000 }
        );
    }

    map.on("style.load", () => {
        styleReady = true;
        // A wider field of view, so one still covers what you can see when right up against the window.
        // This is Mapbox's internal camera setting (no public option), so ignore it if it ever goes away.
        try { map.transform.fov = CAPTURE_FOV; } catch (error) { console.warn("[window] could not widen fov", error); }
        locate();
        applyTimeOfDay();
    });

    setInterval(applyTimeOfDay, 60 * 1000);
}

loadMapbox().then(renderWindowView).catch((error) => console.error("[window] could not render the view", error));

const MAX_VIEWS = 5;

function commonColor(image, from, to) {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 8;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(image, 0, image.height * from, image.width, Math.max(1, image.height * (to - from)), 0, 0, 256, 8);
    const data = ctx.getImageData(0, 0, 256, 8).data;
    const bins = new Map();
    for (let i = 0; i < data.length; i += 4) {
        const key = (data[i] >> 4) << 8 | (data[i + 1] >> 4) << 4 | data[i + 2] >> 4;
        const bin = bins.get(key) || [0, 0, 0, 0];
        bin[0]++; bin[1] += data[i]; bin[2] += data[i + 1]; bin[3] += data[i + 2];
        bins.set(key, bin);
    }
    const [n, r, g, b] = [...bins.values()].reduce((best, bin) => bin[0] > best[0] ? bin : best);
    return new THREE.Color().setRGB(r / n / 255, g / n / 255, b / n / 255).convertSRGBToLinear();
}

AFRAME.registerComponent("window-backdrop", {
    schema: {
        radius: { default: 60 },
        eyeHeight: { default: 1.3 },
        windowY: { default: 1.6 }
    },
    init: function () {
        const d = this.data;
        const geometry = new THREE.SphereGeometry(d.radius, 96, 48, Math.PI, Math.PI, 0, Math.PI);
        const uniforms = {
            sky: { value: new THREE.Color("#9ec9e8") },
            ground: { value: new THREE.Color("#6f7378") }
        };
        for (let i = 0; i < MAX_VIEWS; i++) {
            uniforms["view" + i] = { value: null };
            uniforms["basis" + i] = { value: new THREE.Matrix3() };
            uniforms["used" + i] = { value: 0 };
            uniforms["lens" + i] = { value: new THREE.Vector3(1, 1, 0) };
        }
        uniforms.upView = { value: null };
        uniforms.upBasis = { value: new THREE.Matrix3() };
        uniforms.upLens = { value: new THREE.Vector3(1, 1, 0) };
        uniforms.hasUp = { value: 0 };
        this.uniforms = uniforms;
        const viewCode = (i) => `
            if (used${i} > 0.0) {
                vec3 p = basis${i} * dir;
                if (p.z > 0.01) {
                    vec2 xy = p.xy / p.z / lens${i}.xy + vec2(0.0, lens${i}.z);
                    float w = used${i} * smoothstep(0.0, 0.2, 1.0 - max(abs(xy.x), abs(xy.y)));
                    color += w * texture2D(view${i}, xy * 0.5 + 0.5).rgb;
                    weight += w;
                }
            }`;
        const material = new THREE.ShaderMaterial({
            uniforms,
            side: THREE.BackSide,
            vertexShader: `
                varying vec3 vDir;
                void main() {
                    vDir = position;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }`,
            fragmentShader: `
                uniform vec3 sky, ground;
                uniform sampler2D upView; uniform mat3 upBasis; uniform vec3 upLens; uniform float hasUp;
                ${Array.from({ length: MAX_VIEWS }, (_, i) =>
                    `uniform sampler2D view${i}; uniform mat3 basis${i}; uniform float used${i}; uniform vec3 lens${i};`).join("\n")}
                varying vec3 vDir;
                void main() {
                    vec3 dir = normalize(vDir);
                    vec3 color = vec3(0.0);
                    float weight = 0.0;
                    ${Array.from({ length: MAX_VIEWS }, (_, i) => viewCode(i)).join("\n")}
                    vec3 fill = dir.y > 0.0 ? sky : ground;
                    if (hasUp > 0.5 && dir.y > 0.0) {
                        vec3 p = upBasis * dir;
                        if (p.z > 0.01) {
                            vec2 xy = clamp(p.xy / p.z / upLens.xy + vec2(0.0, upLens.z), -1.0, 1.0);
                            fill = texture2D(upView, xy * 0.5 + 0.5, 3.0).rgb;
                        }
                    }
                    gl_FragColor = vec4(weight > 0.0 ? mix(fill, color / weight, min(weight, 1.0)) : fill, 1.0);
                    #include <encodings_fragment>
                }`
        });
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(0, d.eyeHeight - d.windowY, 0);
        this.el.setObject3D("mesh", mesh);
        this.addAttribution(mesh.position);

        this.onViews = async (e) => {
            const { views, fov, aspect } = e.detail;
            const images = await Promise.all(views.slice(0, MAX_VIEWS).map((view) => new Promise((resolve, reject) => {
                const image = new Image();
                image.onload = () => resolve(image);
                image.onerror = reject;
                image.src = view.image;
            })));
            for (let i = 0; i < MAX_VIEWS; i++) {
                const old = uniforms["view" + i].value;
                if (old) old.dispose();
                uniforms["view" + i].value = null;
                uniforms["used" + i].value = 0;
            }
            images.forEach((image, i) => {
                const texture = new THREE.Texture(image);
                texture.encoding = THREE.sRGBEncoding;
                texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
                texture.needsUpdate = true;
                uniforms["view" + i].value = texture;
                const view = views[i], halfH = Math.tan((view.fov || fov) / 2 * Math.PI / 180);
                uniforms["basis" + i].value.copy(this.basisFor(view.bearing, view.pitch));
                uniforms["lens" + i].value.set(halfH * aspect, halfH, view.shiftY || 0);
                uniforms["used" + i].value = view.weight || 1;
            });
            const top = views.reduce((best, v, i) => (v.padTop || 0) > (views[best].padTop || 0) ? i : best, 0);
            uniforms.hasUp.value = (views[top].padTop || 0) > 0 ? 1 : 0;
            if (uniforms.hasUp.value) {
                uniforms.upView.value = uniforms["view" + top].value;
                uniforms.upBasis.value.copy(uniforms["basis" + top].value);
                uniforms.upLens.value.copy(uniforms["lens" + top].value);
            }
            const bottom = views.reduce((best, v, i) => v.pitch < views[best].pitch ? i : best, 0);
            uniforms.sky.value.copy(commonColor(images[top], 0, 0.03));
            uniforms.ground.value.copy(commonColor(images[bottom], 0.97, 1));
            this.el.emit("window-view-ready");
        };
        window.addEventListener("window-view", this.onViews);
    },
    basisFor: function (bearing, pitch) {
        const b = bearing * Math.PI / 180, down = (90 - pitch) * Math.PI / 180;
        const right = [Math.cos(b), 0, Math.sin(b)];
        const up = [Math.sin(b) * Math.sin(down), Math.cos(down), -Math.cos(b) * Math.sin(down)];
        const forward = [Math.sin(b) * Math.cos(down), -Math.sin(down), -Math.cos(b) * Math.cos(down)];
        return new THREE.Matrix3().set(...right, ...up, ...forward);
    },
    addAttribution: function (domeCenter) {
        const viewer = new THREE.Vector3(0, domeCenter.y, 0.44);
        const corner = new THREE.Vector3(1.37, -0.77, -0.11);
        const textHeight = 0.035;
        const toCorner = corner.clone().sub(viewer), distance = this.data.radius * 0.9;
        const scale = distance / toCorner.length();

        const canvas = document.createElement("canvas"), fontSize = 64, text = "\u00a9 Mapbox \u00a9 OpenStreetMap";
        const ctx = canvas.getContext("2d");
        ctx.font = `${fontSize}px sans-serif`;
        canvas.width = Math.ceil(ctx.measureText(text).width) + fontSize / 2;
        canvas.height = Math.round(fontSize * 1.4);
        ctx.font = `${fontSize}px sans-serif`;
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "rgba(255, 255, 255, 0.75)";
        ctx.shadowColor = "rgba(0, 0, 0, 0.6)";
        ctx.shadowBlur = fontSize / 4;
        ctx.fillText(text, canvas.width - fontSize / 4, canvas.height / 2);
        const texture = new THREE.CanvasTexture(canvas);
        texture.encoding = THREE.sRGBEncoding;

        const height = textHeight * scale * canvas.height / fontSize, width = height * canvas.width / canvas.height;
        const geometry = new THREE.PlaneGeometry(width, height);
        geometry.translate(-width / 2, height / 2, 0);
        const panel = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }));
        panel.position.copy(viewer).addScaledVector(toCorner, scale);
        this.el.setObject3D("attribution", panel);
        const face = () => {
            this.el.object3D.updateMatrixWorld(true);
            panel.lookAt(this.el.object3D.localToWorld(viewer.clone()));
        };
        if (this.el.sceneEl.hasLoaded) face();
        else this.el.sceneEl.addEventListener("loaded", face, { once: true });
    },
    remove: function () {
        window.removeEventListener("window-view", this.onViews);
    }
});
