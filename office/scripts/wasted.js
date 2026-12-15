AFRAME.registerComponent("wasted-on-fall", {
    schema: {
        fallLimit: { type: "number", default: -15 },
        duration: { type: "number", default: 3000 }
    },
    init: function () {
        this.triggered = false;
    },
    tick: function () {
        if (this.triggered || this.el.is("in-parkour") || this.el.object3D.position.y > this.data.fallLimit) return;
        this.triggered = true;
        const movement = this.el.components["player-movement"];
        if (movement) movement.pause();
        if (document.exitPointerLock) document.exitPointerLock();
        const overlay = document.getElementById("wasted");
        if (overlay) overlay.classList.add("shown");
        setTimeout(() => { window.location.href = returnUrl(); }, this.data.duration);
    }
});
