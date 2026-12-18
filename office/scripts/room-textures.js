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

function fraction(value) {
    return value - Math.floor(value);
}

function surfaceTexture(base, el, perMeterU, perMeterV, horizontal) {
    const w = Number(el.getAttribute("width")) || 1;
    const h = Number(el.getAttribute("height")) || 1;
    const d = Number(el.getAttribute("depth")) || 1;
    el.object3D.updateWorldMatrix(true, false);
    const center = new THREE.Vector3().setFromMatrixPosition(el.object3D.matrixWorld);
    const tex = base.clone();
    tex.needsUpdate = true;
    if (horizontal) {
        tex.repeat.set(w * perMeterU, d * perMeterV);
        tex.offset.set(fraction((center.x - w / 2) * perMeterU), fraction(-(center.z + d / 2) * perMeterV));
    } else {
        const axis = new THREE.Vector3(1, 0, 0).transformDirection(el.object3D.matrixWorld);
        const along = center.x * axis.x + center.z * axis.z;
        tex.repeat.set(w * perMeterU, h * perMeterV);
        tex.offset.set(fraction((along - w / 2) * perMeterU), fraction((center.y - h / 2) * perMeterV));
    }
    return tex;
}

AFRAME.registerComponent("room-textures", {
    init: function () {
        this.el.addEventListener("loaded", function () {
            const wallTex = makeGridTexture("#abafba", "rgba(0,0,0,0.12)", 12);
            const ceilingTex = makeGridTexture("#abafba", "rgba(0,0,0,0.14)", 10);
            const floorTex = makeGridTexture("#0f0f0f", "rgba(0,0,0,0.18)", 2);
            document.querySelectorAll(".wall").forEach(function (el) {
                applyTextureToEntity(el, surfaceTexture(wallTex, el, 1, 1.5, false));
            });
            document.querySelectorAll(".ceiling").forEach(function (el) {
                applyTextureToEntity(el, surfaceTexture(ceilingTex, el, 0.5, 1, true));
            });
            document.querySelectorAll(".floor-tile").forEach(function (el) {
                applyTextureToEntity(el, surfaceTexture(floorTex, el, 1, 1, true));
            });
        });
    }
});
