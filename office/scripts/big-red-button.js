AFRAME.registerComponent("big-red-button", {
    schema: {
        cursor: { type: "selector", default: "#crosshair" },
        reach: { type: "number", default: 6 },
        radius: { type: "number", default: 0.09 },
        travel: { type: "number", default: 0.04 },
        pressTime: { type: "number", default: 200 },
        facing: { type: "number", default: 0 }
    },
    init: function () {
        const d = this.data;
        this.count = 0;
        this.pressedAt = -Infinity;
        const group = new THREE.Group();
        const base = new THREE.Mesh(
            new THREE.CylinderGeometry(d.radius * 1.35, d.radius * 1.45, 0.03, 40),
            new THREE.MeshStandardMaterial({ color: "#1b1b1d", roughness: 0.7, metalness: 0.2 })
        );
        base.position.y = 0.015;
        const collar = new THREE.Mesh(
            new THREE.CylinderGeometry(d.radius * 1.12, d.radius * 1.18, 0.02, 40),
            new THREE.MeshStandardMaterial({ color: "#2a2a2e", roughness: 0.7, metalness: 0.2 })
        );
        collar.position.y = 0.04;
        this.canvas = document.createElement("canvas");
        this.canvas.width = this.canvas.height = 256;
        this.texture = new THREE.CanvasTexture(this.canvas);
        this.texture.encoding = THREE.sRGBEncoding;
        this.texture.anisotropy = 4;
        const red = new THREE.MeshStandardMaterial({ color: "#ff0000", roughness: 0.35 });
        this.cap = new THREE.Mesh(
            new THREE.CylinderGeometry(d.radius, d.radius, 0.045, 48),
            [red, new THREE.MeshStandardMaterial({ map: this.texture, roughness: 0.35 }), red]
        );
        this.capRest = 0.05 + 0.0225;
        this.cap.position.y = this.capRest;
        this.cap.rotation.y = Math.PI / 2 + this.data.facing * Math.PI / 180;
        for (const mesh of [base, collar, this.cap]) {
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            group.add(mesh);
        }
        this.el.setObject3D("mesh", group);
        this.draw();
        this.onClick = this.onClick.bind(this);
        document.addEventListener("click", this.onClick);
    },
    remove: function () {
        document.removeEventListener("click", this.onClick);
        this.el.removeObject3D("mesh");
        this.texture.dispose();
    },
    draw: function () {
        const ctx = this.canvas.getContext("2d");
        const size = this.canvas.width;
        ctx.fillStyle = "#ff0000";
        ctx.fillRect(0, 0, size, size);
        const text = String(this.count);
        let font = 120;
        ctx.font = `${font}px "Times New Roman", Times, serif`;
        while (ctx.measureText(text).width > size * 0.72 && font > 24) {
            font -= 4;
            ctx.font = `${font}px "Times New Roman", Times, serif`;
        }
        ctx.fillStyle = "#ffffff";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(text, size / 2, size / 2 + font * 0.06);
        this.texture.needsUpdate = true;
    },
    aimedAt: function () {
        const raycaster = this.data.cursor && this.data.cursor.components.raycaster;
        if (!raycaster) return false;
        const nearest = raycaster.intersections.find((hit) => isShown(hit.object));
        if (!nearest || nearest.distance > this.data.reach) return false;
        let object = nearest.object;
        while (object) {
            if (object === this.el.object3D) return true;
            object = object.parent;
        }
        return false;
    },
    onClick: function (evt) {
        if (!isAimedClick(evt) || !this.aimedAt()) return;
        this.count += 1;
        this.draw();
        this.pressedAt = performance.now();
    },
    tick: function () {
        const elapsed = performance.now() - this.pressedAt;
        const t = elapsed / this.data.pressTime;
        if (t > 1.2 && this.cap.position.y === this.capRest) return;
        const depth = t < 0.25 ? t / 0.25 : t < 1 ? 1 - (t - 0.25) / 0.75 : 0;
        const eased = depth * depth * (3 - 2 * depth);
        this.cap.position.y = t >= 1 ? this.capRest : this.capRest - this.data.travel * eased;
        if (typeof requestShadowUpdate === "function") requestShadowUpdate(1);
    }
});
