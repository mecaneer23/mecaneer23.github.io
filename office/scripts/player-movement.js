const STANDING_EYE_HEIGHT = 1.3;

AFRAME.registerComponent("player-movement", {
    schema: {
        acceleration: { type: "number", default: 2 },
        maxVelocity: { type: "number", default: 0.08 },
        friction: { type: "number", default: 12 },
        jumpForce: { type: "number", default: 0.25 },
        gravity: { type: "number", default: -0.02 },
        fallbackGroundY: { type: "number", default: -50 },
        crouchOffset: { type: "number", default: -0.4 },
        crouchSpeedMult: { type: "number", default: 0.5 },
        radius: { type: "number", default: 0.45 },
        feetBelowRig: { type: "number", default: 0.35 },
        headAboveEye: { type: "number", default: 0.1 }
    },
    init: function () {
        this.velocity = new THREE.Vector3(0, 0, 0);
        this.velocityY = 0;
        this.tickCount = 0;
        this.keys = { w: false, a: false, s: false, d: false, shift: false };
        this.forward = new THREE.Vector3();
        this.right = new THREE.Vector3();
        this.moveDir = new THREE.Vector3();
        this.currentCrouchOffset = 0;
        this.onGround = false;
        this.onKeyDown = this.onKeyDown.bind(this);
        this.onKeyUp = this.onKeyUp.bind(this);
        window.addEventListener("keydown", this.onKeyDown);
        window.addEventListener("keyup", this.onKeyUp);
    },
    onKeyDown: function (e) {
        const k = e.code;
        if (k === "KeyW" || k === "ArrowUp") { this.keys.w = true; e.preventDefault(); }
        if (k === "KeyS" || k === "ArrowDown") { this.keys.s = true; e.preventDefault(); }
        if (k === "KeyA" || k === "ArrowLeft") { this.keys.a = true; e.preventDefault(); }
        if (k === "KeyD" || k === "ArrowRight") { this.keys.d = true; e.preventDefault(); }
        if (k === "Space") {
            e.preventDefault();
            if (this.onGround) this.velocityY = this.data.jumpForce;
        }
        if (k === "ShiftLeft" || k === "ShiftRight") {
            this.keys.shift = true;
        }
    },
    onKeyUp: function (e) {
        const k = e.code;
        if (k === "KeyW" || k === "ArrowUp") this.keys.w = false;
        if (k === "KeyS" || k === "ArrowDown") this.keys.s = false;
        if (k === "KeyA" || k === "ArrowLeft") this.keys.a = false;
        if (k === "KeyD" || k === "ArrowRight") this.keys.d = false;
        if (k === "ShiftLeft" || k === "ShiftRight") this.keys.shift = false;
    },
    tick: function (time, delta) {
        const dt = Math.min((delta || 16) / 1000, 0.1);
        const d = this.data;
        const obj = this.el.object3D;
        if (!obj) return;
        const px = obj.position.x, py = obj.position.y, pz = obj.position.z;

        const cameraEl = this.el.sceneEl && this.el.sceneEl.camera && this.el.sceneEl.camera.el ? this.el.sceneEl.camera.el : null;
        if (cameraEl && cameraEl.object3D) {
            cameraEl.object3D.updateMatrixWorld(true);
            this.forward.set(0, 0, -1).applyQuaternion(cameraEl.object3D.quaternion);
            this.forward.y = 0;
            if (this.forward.lengthSq() > 0.0001) this.forward.normalize();
            else this.forward.set(0, 0, 1);
            this.right.set(1, 0, 0).applyQuaternion(cameraEl.object3D.quaternion);
            this.right.y = 0;
            if (this.right.lengthSq() > 0.0001) this.right.normalize();
            else this.right.set(1, 0, 0);
        } else {
            this.forward.set(0, 0, -1);
            this.right.set(1, 0, 0);
        }

        const moveX = (this.keys.d ? 1 : 0) - (this.keys.a ? 1 : 0);
        const moveZ = (this.keys.w ? 1 : 0) - (this.keys.s ? 1 : 0);

        const speedMult = this.keys.shift ? d.crouchSpeedMult : 1;
        const accel = d.acceleration * speedMult;
        const maxVel = d.maxVelocity * speedMult;

        this.moveDir.set(0, 0, 0);
        if (moveX !== 0 || moveZ !== 0) {
            this.moveDir.addScaledVector(this.forward, moveZ).addScaledVector(this.right, moveX);
            if (this.moveDir.lengthSq() > 0.0001) this.moveDir.normalize();
            this.velocity.x += this.moveDir.x * accel * dt;
            this.velocity.z += this.moveDir.z * accel * dt;
        }
        const speed = Math.sqrt(this.velocity.x * this.velocity.x + this.velocity.z * this.velocity.z);
        if (speed > maxVel) {
            const scale = maxVel / speed;
            this.velocity.x *= scale;
            this.velocity.z *= scale;
        }
        const frictionFactor = 1 - Math.min(1, d.friction * dt);
        if (moveX === 0 && moveZ === 0) {
            this.velocity.x *= frictionFactor;
            this.velocity.z *= frictionFactor;
        }

        const previousFeet = py - d.feetBelowRig;
        const body = {
            x: px + this.velocity.x,
            z: pz + this.velocity.z,
            feet: previousFeet + this.velocityY,
            radius: d.radius,
            height: d.feetBelowRig + STANDING_EYE_HEIGHT + this.currentCrouchOffset + d.headAboveEye
        };
        this.velocityY += d.gravity;
        resolveCollisions(colliderBoxes(), body, previousFeet, this.velocity);
        if (body.feet < d.fallbackGroundY) {
            body.feet = d.fallbackGroundY;
            body.onGround = true;
        }
        if (body.onGround && this.velocityY < 0) this.velocityY = 0;
        if (body.hitCeiling && this.velocityY > 0) this.velocityY = 0;
        this.onGround = body.onGround;

        const roundForAttribute = (value) => Math.round(value * 1e6) / 1e6;
        const newX = roundForAttribute(body.x);
        const newY = roundForAttribute(body.feet + d.feetBelowRig);
        const newZ = roundForAttribute(body.z);
        obj.position.set(newX, newY, newZ);
        this.el.setAttribute("position", { x: newX, y: newY, z: newZ });

        const targetCrouch = this.keys.shift ? d.crouchOffset : 0;
        const crouchSpeed = 8;
        this.currentCrouchOffset += (targetCrouch - this.currentCrouchOffset) * Math.min(1, crouchSpeed * dt);
        if (cameraEl && cameraEl.object3D) {
            cameraEl.object3D.position.y = STANDING_EYE_HEIGHT + this.currentCrouchOffset;
        }

        const hourHand = document.getElementById("hour-hand");
        const minuteHand = document.getElementById("minute-hand");
        const secondHand = document.getElementById("second-hand");
        const now = new Date();
        const hours = now.getHours();
        const minutes = now.getMinutes();
        const seconds = now.getSeconds();
        hourHand.setAttribute("rotation", `0 0 ${360 - (hours * 30 + minutes / 2)}`);
        minuteHand.setAttribute("rotation", `0 0 ${360 - (minutes * 6 + seconds / 12)}`);
        secondHand.setAttribute("rotation", `0 0 ${360 - (seconds * 6)}`);

        this.tickCount = (this.tickCount || 0) + 1;
    },
    remove: function () {
        window.removeEventListener("keydown", this.onKeyDown);
        window.removeEventListener("keyup", this.onKeyUp);
    }
});
