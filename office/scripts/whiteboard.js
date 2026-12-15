function distanceToSegment(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const lengthSq = dx * dx + dy * dy;
    const t = lengthSq ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSq)) : 0;
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function segmentsCross(a, b, c, d) {
    const side = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
    const d1 = side(c, d, a), d2 = side(c, d, b), d3 = side(a, b, c), d4 = side(a, b, d);
    return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
}

function segmentDistance(a, b, c, d) {
    if (segmentsCross(a, b, c, d)) return 0;
    return Math.min(distanceToSegment(a, c, d), distanceToSegment(b, c, d), distanceToSegment(c, a, b), distanceToSegment(d, a, b));
}

function bezierPoints(p0, p1, p2, p3, steps = 16) {
    const points = [];
    for (let i = 0; i <= steps; i++) {
        const t = i / steps, u = 1 - t;
        points.push({
            x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
            y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y
        });
    }
    return points;
}

function arcPoints(centre, radius, fromDegrees, toDegrees, stepDegrees = 6) {
    const points = [];
    const steps = Math.max(1, Math.round(Math.abs(toDegrees - fromDegrees) / stepDegrees));
    for (let i = 0; i <= steps; i++) {
        const angle = (fromDegrees + (toDegrees - fromDegrees) * i / steps) * Math.PI / 180;
        points.push({ x: centre.x + Math.cos(angle) * radius, y: centre.y + Math.sin(angle) * radius });
    }
    return points;
}

AFRAME.registerComponent("accent-color", {
    schema: { type: "color", default: "#c62828" },
    init: function () {
        this.recolor = this.recolor.bind(this);
        this.el.addEventListener("model-loaded", this.recolor);
        if (this.el.getObject3D("mesh")) this.recolor();
    },
    remove: function () {
        clearTimeout(this.retry);
        this.el.removeEventListener("model-loaded", this.recolor);
    },
    recolor: function () {
        const mesh = this.el.getObject3D("mesh");
        if (!mesh) return;
        let waiting = false;
        mesh.traverse((child) => {
            const image = child.isMesh && child.material && child.material.map && child.material.map.image;
            if (child.isMesh && child.material && child.material.map && !(image && image.width)) waiting = true;
        });
        if (waiting) {
            clearTimeout(this.retry);
            this.retry = setTimeout(this.recolor, 100);
            return;
        }
        const accent = new THREE.Color(this.data);
        mesh.traverse((child) => {
            if (!child.isMesh || !child.material || !child.material.map || !child.geometry.attributes.uv) return;
            const image = child.material.map.image;
            const canvas = document.createElement("canvas");
            canvas.width = image.width;
            canvas.height = image.height;
            const ctx = canvas.getContext("2d");
            ctx.drawImage(image, 0, 0);
            const pixels = ctx.getImageData(0, 0, image.width, image.height).data;
            const uv = child.geometry.attributes.uv;
            const colors = new Float32Array(uv.count * 3);
            const colour = new THREE.Color();
            for (let i = 0; i < uv.count; i++) {
                const x = Math.min(image.width - 1, Math.max(0, Math.floor(uv.getX(i) * image.width)));
                const y = Math.min(image.height - 1, Math.max(0, Math.floor((1 - uv.getY(i)) * image.height)));
                const o = (y * image.width + x) * 4;
                const r = pixels[o], g = pixels[o + 1], b = pixels[o + 2];
                if (Math.max(r, g, b) - Math.min(r, g, b) > 40) colour.copy(accent);
                else colour.setRGB(r / 255, g / 255, b / 255).convertSRGBToLinear();
                colour.toArray(colors, i * 3);
            }
            child.geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
            const material = child.material.clone();
            material.map = null;
            material.vertexColors = true;
            material.color.set("#ffffff");
            material.needsUpdate = true;
            child.material = material;
        });
    }
});

const WHITEBOARD_DRAWINGS = {
    duck: function (width, height) {
        const size = height * 0.7;
        const origin = { x: width / 2 - 0.505 * size, y: height / 2 - 0.465 * size };
        const scale = (points) => points.map((p) => ({ x: origin.x + p.x * size, y: origin.y + p.y * size }));
        const P = (x, y) => ({ x, y });
        const head = { x: 0.66, y: 0.28 };
        const ink = { color: "#111111", width: 10 };
        const headAndBeak = [
            ...arcPoints(head, 0.15, 150, 345),
            P(0.95, 0.285),
            ...arcPoints(head, 0.15, 20, 60)
        ];
        const body = [
            ...bezierPoints(P(0.735, 0.41), P(0.93, 0.45), P(0.91, 0.73), P(0.65, 0.76)),
            ...bezierPoints(P(0.65, 0.76), P(0.42, 0.79), P(0.24, 0.73), P(0.15, 0.62)).slice(1),
            P(0.06, 0.4),
            ...bezierPoints(P(0.06, 0.4), P(0.2, 0.5), P(0.4, 0.47), P(0.53, 0.355))
        ];
        const wing = [
            ...bezierPoints(P(0.3, 0.53), P(0.42, 0.46), P(0.6, 0.48), P(0.63, 0.57)),
            ...bezierPoints(P(0.63, 0.57), P(0.56, 0.69), P(0.38, 0.67), P(0.3, 0.53)).slice(1)
        ];
        return [
            { ...ink, points: scale(headAndBeak) },
            { ...ink, points: scale(body) },
            { ...ink, points: scale(wing) },
            { color: ink.color, width: 22, points: scale([P(0.7, 0.245)]) }
        ];
    }
};

AFRAME.registerComponent("drawing-board", {
    schema: {
        resolution: { type: "number", default: 1024 },
        background: { type: "color", default: "#ffffff" },
        penColor: { type: "color", default: "#111111" },
        penWidth: { type: "number", default: 8 },
        eraserRadius: { type: "number", default: 20 },
        drawing: { type: "string", default: "" },
        maxDistance: { type: "number", default: 2 }
    },
    init: function () {
        const geometry = this.el.getAttribute("geometry");
        this.canvas = document.createElement("canvas");
        this.canvas.height = this.data.resolution;
        this.canvas.width = Math.round(this.data.resolution * geometry.width / geometry.height);
        this.ctx = this.canvas.getContext("2d");
        this.texture = new THREE.CanvasTexture(this.canvas);
        this.texture.encoding = THREE.sRGBEncoding;
        this.texture.anisotropy = 8;
        const preset = WHITEBOARD_DRAWINGS[this.data.drawing];
        this.eyePosition = new THREE.Vector3();
        this.strokes = preset ? preset(this.canvas.width, this.canvas.height) : [];
        this.mode = null;
        this.currentStroke = null;
        this.lastPoint = null;
        this.redraw();
        this.applyTexture = () => {
            const mesh = this.el.getObject3D("mesh");
            if (!mesh) return;
            mesh.material.map = this.texture;
            mesh.material.color.set("#ffffff");
            mesh.material.roughness = 0.35;
            mesh.material.needsUpdate = true;
        };
        this.applyTexture();
        this.el.addEventListener("loaded", this.applyTexture);
        this.onMouseDown = (evt) => {
            if (evt.button !== 0 && evt.button !== 2) return;
            if (!this.crosshairPoint()) return;
            this.mode = evt.button === 2 ? "erase" : "draw";
            this.currentStroke = null;
            this.lastPoint = null;
        };
        this.onMouseUp = () => {
            this.mode = null;
            this.currentStroke = null;
            this.lastPoint = null;
        };
        this.onContextMenu = (evt) => {
            if (this.mode === "erase" || this.crosshairPoint()) evt.preventDefault();
        };
        document.addEventListener("mousedown", this.onMouseDown);
        document.addEventListener("mouseup", this.onMouseUp);
        document.addEventListener("contextmenu", this.onContextMenu);
    },
    remove: function () {
        this.el.removeEventListener("loaded", this.applyTexture);
        document.removeEventListener("mousedown", this.onMouseDown);
        document.removeEventListener("mouseup", this.onMouseUp);
        document.removeEventListener("contextmenu", this.onContextMenu);
        this.texture.dispose();
    },
    crosshairPoint: function () {
        const cursorEl = document.querySelector("[cursor]");
        const raycaster = cursorEl && cursorEl.components.raycaster;
        if (!raycaster) return null;
        const hit = raycaster.getIntersection(this.el);
        if (!hit || !hit.uv) return null;
        const camera = this.el.sceneEl.camera;
        if (camera) {
            camera.getWorldPosition(this.eyePosition);
            if (this.eyePosition.distanceTo(hit.point) > this.data.maxDistance) return null;
        }
        return { x: hit.uv.x * this.canvas.width, y: (1 - hit.uv.y) * this.canvas.height };
    },
    paintSegment: function (stroke, from, to) {
        const ctx = this.ctx;
        ctx.strokeStyle = stroke.color;
        ctx.fillStyle = stroke.color;
        ctx.lineWidth = stroke.width;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        if (from === to) {
            ctx.beginPath();
            ctx.arc(to.x, to.y, stroke.width / 2, 0, Math.PI * 2);
            ctx.fill();
            return;
        }
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
        ctx.stroke();
    },
    redraw: function () {
        const ctx = this.ctx;
        ctx.fillStyle = this.data.background;
        ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
        for (const stroke of this.strokes) {
            const points = stroke.points;
            this.paintSegment(stroke, points[0], points[0]);
            for (let i = 1; i < points.length; i++) this.paintSegment(stroke, points[i - 1], points[i]);
        }
        this.texture.needsUpdate = true;
    },
    strokeTouches: function (stroke, from, to) {
        const reach = this.data.eraserRadius + stroke.width / 2;
        const points = stroke.points;
        if (points.length === 1) return distanceToSegment(points[0], from, to) <= reach;
        for (let i = 1; i < points.length; i++) {
            if (segmentDistance(points[i - 1], points[i], from, to) <= reach) return true;
        }
        return false;
    },
    draw: function (point) {
        if (!this.currentStroke) {
            this.currentStroke = { color: this.data.penColor, width: this.data.penWidth, points: [point] };
            this.strokes.push(this.currentStroke);
            this.paintSegment(this.currentStroke, point, point);
        } else {
            const points = this.currentStroke.points;
            this.paintSegment(this.currentStroke, points[points.length - 1], point);
            points.push(point);
        }
        this.texture.needsUpdate = true;
    },
    erase: function (from, to) {
        const remaining = this.strokes.filter((stroke) => !this.strokeTouches(stroke, from, to));
        if (remaining.length === this.strokes.length) return;
        this.strokes = remaining;
        if (this.currentStroke && !remaining.includes(this.currentStroke)) this.currentStroke = null;
        this.redraw();
    },
    tick: function () {
        if (!this.mode) return;
        const point = this.crosshairPoint();
        if (!point) {
            this.currentStroke = null;
            this.lastPoint = null;
            return;
        }
        if (this.mode === "draw") this.draw(point);
        else this.erase(this.lastPoint || point, point);
        this.lastPoint = point;
    }
});
