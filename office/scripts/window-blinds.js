const AC_PALETTE_UV = [0.718, 0.804];

AFRAME.registerComponent("window-blinds", {
    schema: {
        width: { default: 3.04 },
        top: { default: 0.9 },
        bottom: { default: -0.875 },
        slatDepth: { default: 0.056 },
        spacing: { default: 0.048 },
        stackGap: { default: 0.007 },
        closedTilt: { default: 84 },
        tiltTime: { default: 1.2 },
        pause: { default: 0.35 },
        raiseTime: { default: 2.2 }
    },
    init: function () {
        const d = this.data;
        const material = new THREE.MeshPhongMaterial({ color: "#e6e6e6" });
        const group = new THREE.Group();
        const rail = new THREE.Mesh(new THREE.BoxGeometry(d.width + 0.04, 0.05, 0.07), material);
        rail.position.set(0, d.top + 0.025, 0);
        group.add(rail);
        const count = Math.floor((d.top - d.bottom) / d.spacing);
        const slatGeometry = new THREE.BoxGeometry(d.width, 0.003, d.slatDepth);
        this.slats = [];
        for (let i = 0; i < count; i++) {
            const slat = new THREE.Mesh(slatGeometry, material);
            slat.position.y = d.top - (i + 1) * d.spacing;
            group.add(slat);
            this.slats.push(slat);
        }
        this.bottomRail = new THREE.Mesh(new THREE.BoxGeometry(d.width, 0.012, d.slatDepth + 0.006), material);
        this.bottomRail.position.y = d.bottom + 0.006;
        group.add(this.bottomRail);
        this.el.setObject3D("blinds", group);
        this.group = group;
        this.matchAirConditioner();

        this.closedY = this.slats.map((slat) => slat.position.y);
        this.railStart = this.bottomRail.position.y;
        this.railEnd = d.top - (count + 1) * d.stackGap;
        this.duration = d.tiltTime + d.pause + d.raiseTime;
        this.progress = 0;
        this.direction = 0;
        this.canToggle = false;
        this.applyProgress();
        this.el.parentNode.addEventListener("window-view-ready", () => {
            setTimeout(() => { this.direction = 1; }, 300);
        }, { once: true });
        this.el.addEventListener("click", () => {
            if (!this.canToggle || !isAimedClick()) return;
            this.direction = this.direction ? -this.direction : (this.progress > 0 ? -1 : 1);
        });
    },
    matchAirConditioner: function () {
        const ac = document.getElementById("air-conditioner");
        const apply = () => {
            let acMaterial = null;
            ac.getObject3D("mesh")?.traverse((o) => { if (o.isMesh && !acMaterial) acMaterial = o.material; });
            if (!acMaterial) return;
            ac.removeEventListener("model-loaded", apply);
            const geometries = new Set();
            this.group.traverse((o) => {
                if (!o.isMesh) return;
                o.material = acMaterial;
                geometries.add(o.geometry);
            });
            for (const geometry of geometries) {
                const uv = geometry.attributes.uv;
                for (let i = 0; i < uv.count; i++) uv.setXY(i, AC_PALETTE_UV[0], AC_PALETTE_UV[1]);
                uv.needsUpdate = true;
            }
        };
        ac.addEventListener("model-loaded", apply);
        apply();
    },
    setTilt: function (degrees) {
        const angle = degrees * Math.PI / 180;
        for (const slat of this.slats) slat.rotation.x = angle;
    },
    tick: function (time, delta) {
        if (!this.direction) return;
        this.progress = Math.min(Math.max(this.progress + this.direction * delta / 1000, 0), this.duration);
        this.applyProgress();
        requestShadowUpdate(2);
        if (this.progress === 0 || this.progress === this.duration) {
            if (this.progress === this.duration) this.canToggle = true;
            this.direction = 0;
        }
    },
    applyProgress: function () {
        const d = this.data, t = this.progress;
        const ease = (x) => x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
        this.setTilt(d.closedTilt * (1 - ease(Math.min(t / d.tiltTime, 1))));
        const raise = ease(Math.min(Math.max((t - d.tiltTime - d.pause) / d.raiseTime, 0), 1));
        const railY = this.railStart + (this.railEnd - this.railStart) * raise;
        this.bottomRail.position.y = railY;
        const count = this.slats.length;
        this.slats.forEach((slat, i) => {
            slat.position.y = Math.max(this.closedY[i], railY + (count - i) * d.stackGap);
        });
    }
});
