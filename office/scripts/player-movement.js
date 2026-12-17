const STANDING_EYE_HEIGHT = 1.3;
const PHYSICS_RATE = 60;
const JUMP_BUFFER_MS = 150;
const COYOTE_MS = 100;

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
        headAboveEye: { type: "number", default: 0.1 },
        sprintBoost: { type: "number", default: 1.6 },
        sprintBuildTime: { type: "number", default: 2.5 },
        sprintDrainRate: { type: "number", default: 4 }
    },
    init: function () {
        this.velocity = new THREE.Vector3(0, 0, 0);
        this.velocityY = 0;
        this.tickCount = 0;
        this.walkTime = 0;
        this.keys = { w: false, a: false, s: false, d: false, shift: false };
        this.forward = new THREE.Vector3();
        this.right = new THREE.Vector3();
        this.moveDir = new THREE.Vector3();
        this.currentCrouchOffset = 0;
        this.onGround = false;
        this.groundedAt = -Infinity;
        this.jumpRequestedAt = -Infinity;
        this.onKeyDown = this.onKeyDown.bind(this);
        this.onKeyUp = this.onKeyUp.bind(this);
        window.addEventListener("keydown", this.onKeyDown);
        window.addEventListener("keyup", this.onKeyUp);
        this.onBlur = this.onBlur.bind(this);
        window.addEventListener("blur", this.onBlur);
        document.addEventListener("visibilitychange", this.onBlur);
    },
    onBlur: function () {
        for (const key of Object.keys(this.keys)) this.keys[key] = false;
        this.walkTime = 0;
        this.jumpRequestedAt = -Infinity;
        const camera = this.el.sceneEl && this.el.sceneEl.camera && this.el.sceneEl.camera.el;
        const look = camera && camera.components["look-controls"];
        if (look && look.mouseDown) look.onMouseUp();
    },
    onKeyDown: function (e) {
        const k = e.code;
        if (k === "KeyW" || k === "ArrowUp") { this.keys.w = true; e.preventDefault(); }
        if (k === "KeyS" || k === "ArrowDown") { this.keys.s = true; e.preventDefault(); }
        if (k === "KeyA" || k === "ArrowLeft") { this.keys.a = true; e.preventDefault(); }
        if (k === "KeyD" || k === "ArrowRight") { this.keys.d = true; e.preventDefault(); }
        if (k === "Space") {
            e.preventDefault();
            this.jumpRequestedAt = performance.now();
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
        if (this.el.is("intro")) {
            const introCamera = this.el.sceneEl && this.el.sceneEl.camera && this.el.sceneEl.camera.el;
            if (introCamera) introCamera.object3D.position.y = STANDING_EYE_HEIGHT + this.currentCrouchOffset;
            return;
        }
        const dt = Math.min((delta || 16) / 1000, 0.1);
        const d = this.data;
        const obj = this.el.object3D;
        if (!obj) return;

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

        const frames = dt * PHYSICS_RATE;
        const steps = Math.max(1, Math.ceil(frames - 1e-6));
        const boxes = colliderBoxes();
        const stepTime = performance.now();
        for (let i = 0; i < steps; i++) this.step(frames / steps, dt / steps, boxes, stepTime);

        const roundForAttribute = (value) => Math.round(value * 1e6) / 1e6;
        const p = obj.position;
        const newX = roundForAttribute(p.x), newY = roundForAttribute(p.y), newZ = roundForAttribute(p.z);
        obj.position.set(newX, newY, newZ);
        this.el.setAttribute("position", { x: newX, y: newY, z: newZ });

        const targetCrouch = this.keys.shift ? d.crouchOffset : 0;
        const crouchSpeed = 8;
        this.currentCrouchOffset += (targetCrouch - this.currentCrouchOffset) * Math.min(1, crouchSpeed * dt);
        if (cameraEl && cameraEl.object3D) {
            cameraEl.object3D.position.y = STANDING_EYE_HEIGHT + this.currentCrouchOffset;
        }

        this.tickCount = (this.tickCount || 0) + 1;
    },
    step: function (frames, stepDt, boxes, now) {
        const d = this.data;
        const position = this.el.object3D.position;
        const moveX = (this.keys.d ? 1 : 0) - (this.keys.a ? 1 : 0);
        const moveZ = (this.keys.w ? 1 : 0) - (this.keys.s ? 1 : 0);
        const moving = moveX !== 0 || moveZ !== 0;
        this.moveDir.set(0, 0, 0);
        if (moving) {
            this.moveDir.addScaledVector(this.forward, moveZ).addScaledVector(this.right, moveX);
            if (this.moveDir.lengthSq() > 0.0001) this.moveDir.normalize();
            const currentSpeed = Math.hypot(this.velocity.x, this.velocity.z);
            const heading = currentSpeed > 1e-4 ? (this.velocity.x * this.moveDir.x + this.velocity.z * this.moveDir.z) / currentSpeed : 1;
            if (heading < -0.3) this.walkTime = 0;
            else this.walkTime = Math.min(d.sprintBuildTime, this.walkTime + stepDt * Math.max(0, heading));
        } else {
            this.walkTime = Math.max(0, this.walkTime - stepDt * d.sprintDrainRate);
        }
        const build = Math.min(1, this.walkTime / d.sprintBuildTime);
        const boost = 1 + (d.sprintBoost - 1) * build * build * (3 - 2 * build);
        const speedMult = (this.keys.shift ? d.crouchSpeedMult : 1) * boost;
        const accel = d.acceleration * speedMult;
        const maxVel = d.maxVelocity * speedMult;

        if (moving) {
            this.velocity.x += this.moveDir.x * accel * stepDt;
            this.velocity.z += this.moveDir.z * accel * stepDt;
        }
        const speed = Math.sqrt(this.velocity.x * this.velocity.x + this.velocity.z * this.velocity.z);
        if (speed > maxVel) {
            const scale = maxVel / speed;
            this.velocity.x *= scale;
            this.velocity.z *= scale;
        }
        if (!moving) {
            const frictionFactor = 1 - Math.min(1, d.friction * stepDt);
            this.velocity.x *= frictionFactor;
            this.velocity.z *= frictionFactor;
        }

        const canJump = this.onGround || (now - this.groundedAt <= COYOTE_MS && this.velocityY <= 0);
        if (canJump && now - this.jumpRequestedAt <= JUMP_BUFFER_MS) {
            this.velocityY = d.jumpForce - d.gravity / 2;
            this.jumpRequestedAt = -Infinity;
            this.groundedAt = -Infinity;
            this.onGround = false;
        }

        const previousFeet = position.y - d.feetBelowRig;
        const body = {
            x: position.x + this.velocity.x * frames,
            z: position.z + this.velocity.z * frames,
            feet: previousFeet + this.velocityY * frames + d.gravity * frames * frames / 2,
            radius: d.radius,
            height: d.feetBelowRig + STANDING_EYE_HEIGHT + this.currentCrouchOffset + d.headAboveEye,
            snap: this.onGround && this.velocityY <= 0
        };
        this.velocityY += d.gravity * frames;
        const intended = Math.hypot(body.x - position.x, body.z - position.z);
        resolveCollisions(boxes, body, previousFeet, this.velocity);
        if (body.feet < d.fallbackGroundY) {
            body.feet = d.fallbackGroundY;
            body.onGround = true;
        }
        if (body.onGround && this.velocityY < 0) this.velocityY = 0;
        if (body.hitCeiling && this.velocityY > 0) this.velocityY = 0;
        this.onGround = body.onGround;
        if (this.onGround) this.groundedAt = now;
        if (moving && intended > 1e-4) {
            const travelled = Math.hypot(body.x - position.x, body.z - position.z);
            if (travelled < intended * 0.6) this.walkTime *= Math.max(0, 1 - 6 * stepDt);
        }
        position.set(body.x, body.feet + d.feetBelowRig, body.z);
    },
    remove: function () {
        window.removeEventListener("keydown", this.onKeyDown);
        window.removeEventListener("keyup", this.onKeyUp);
        window.removeEventListener("blur", this.onBlur);
        document.removeEventListener("visibilitychange", this.onBlur);
    }
});
