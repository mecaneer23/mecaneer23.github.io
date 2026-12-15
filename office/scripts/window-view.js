const WINDOW_VIEW_VERSION = 6;
document.getElementById("window-renderer").src =
    "window-view.html?capture&v=" + WINDOW_VIEW_VERSION + (window.location.search ? "&" + window.location.search.slice(1) : "");

const MAX_VIEWS = 5;

function commonColour(image, from, to) {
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
                    colour += w * texture2D(view${i}, xy * 0.5 + 0.5).rgb;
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
                    vec3 colour = vec3(0.0);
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
                    gl_FragColor = vec4(weight > 0.0 ? mix(fill, colour / weight, min(weight, 1.0)) : fill, 1.0);
                    #include <encodings_fragment>
                }`
        });
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(0, d.eyeHeight - d.windowY, 0);
        this.el.setObject3D("mesh", mesh);
        this.addAttribution(mesh.position);

        this.onMessage = async (e) => {
            if (e.origin !== window.location.origin || e.data?.type !== "window-view") return;
            const { fov = 36.87, aspect = 2.4 } = e.data;
            const views = e.data.views || [{ image: e.data.image, bearing: 0, pitch: e.data.pitch || 85 }];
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
            uniforms.sky.value.copy(commonColour(images[top], 0, 0.03));
            uniforms.ground.value.copy(commonColour(images[bottom], 0.97, 1));
            this.el.emit("window-view-ready");
        };
        window.addEventListener("message", this.onMessage);
    },
    basisFor: function (bearing, pitch) {
        const b = bearing * Math.PI / 180, down = (90 - pitch) * Math.PI / 180;
        const right = [Math.cos(b), 0, Math.sin(b)];
        const up = [Math.sin(b) * Math.sin(down), Math.cos(down), -Math.cos(b) * Math.sin(down)];
        const forward = [Math.sin(b) * Math.cos(down), -Math.sin(down), -Math.cos(b) * Math.cos(down)];
        return new THREE.Matrix3().set(...right, ...up, ...forward);
    },
    addAttribution: function (domeCentre) {
        const viewer = new THREE.Vector3(0, domeCentre.y, 0.44);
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
        window.removeEventListener("message", this.onMessage);
    }
});
