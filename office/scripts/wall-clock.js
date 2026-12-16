AFRAME.registerComponent("wall-clock", {
    schema: {
        hour: { type: "selector", default: "#hour-hand" },
        minute: { type: "selector", default: "#minute-hand" },
        second: { type: "selector", default: "#second-hand" }
    },
    init: function () {
        this.update();
    },
    update: function () {
        this.lastSecond = null;
        this.setHands();
    },
    tick: function () {
        this.setHands();
    },
    setHands: function () {
        const now = new Date();
        const seconds = now.getSeconds();
        if (seconds === this.lastSecond) return;
        this.lastSecond = seconds;
        const minutes = now.getMinutes();
        const hours = now.getHours();
        const turn = (el, degrees) => {
            if (el) el.object3D.rotation.z = -THREE.MathUtils.degToRad(degrees);
        };
        turn(this.data.hour, hours * 30 + minutes / 2);
        turn(this.data.minute, minutes * 6 + seconds / 12);
        turn(this.data.second, seconds * 6);
    }
});
