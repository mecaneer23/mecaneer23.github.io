function makeGridTexture(baseColor, lineColor, gridSize) {
    const size = 128;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = baseColor;
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 1;
    const step = Math.max(4, Math.floor(size / gridSize));
    for (let i = 0; i <= size; i += step) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, size);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(size, i);
        ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(6, 6);
    return tex;
}

function applyTextureToEntity(el, texture) {
    if (!el || !el.object3D) return;
    el.object3D.traverse(function (child) {
        if (child.isMesh && child.material) {
            const mat = child.material;
            if (Array.isArray(mat)) mat.forEach(function (m) { m.map = texture; m.needsUpdate = true; });
            else { mat.map = texture; mat.needsUpdate = true; }
        }
    });
}

AFRAME.registerComponent("room-textures", {
    init: function () {
        this.el.addEventListener("loaded", function () {
            const T = window.THREE || (window.AFRAME && window.AFRAME.THREE);
            if (!T) return;
            const wallTex = makeGridTexture("#abafba", "rgba(0,0,0,0.12)", 12);
            const ceilingTex = makeGridTexture("#abafba", "rgba(0,0,0,0.14)", 10);
            const floorTex = makeGridTexture("#0f0f0f", "rgba(0,0,0,0.18)", 2);
            ["wall-back", "wall-right", "wall-front"].forEach(function (id) {
                const el = document.getElementById(id);
                if (el) applyTextureToEntity(el, wallTex);
            });
            document.querySelectorAll("#wall-left .wall-piece").forEach(function (el) {
                const w = Number(el.getAttribute("width")), h = Number(el.getAttribute("height"));
                const pos = el.getAttribute("position");
                const tex = wallTex.clone();
                tex.needsUpdate = true;
                tex.repeat.set(w, h * 1.5);
                tex.offset.set(pos.x - w / 2 + 3, (pos.y - h / 2 + 2) * 1.5);
                applyTextureToEntity(el, tex);
            });
            const ceilingEl = document.getElementById("ceiling");
            if (ceilingEl) applyTextureToEntity(ceilingEl, ceilingTex);
            document.querySelectorAll(".floor-tile").forEach(function (el) {
                applyTextureToEntity(el, floorTex);
            });
        });
    }
});
