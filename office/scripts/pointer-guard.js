let pointerLockedOnPress = false;

document.addEventListener("mousedown", () => {
    pointerLockedOnPress = !!document.pointerLockElement;
}, true);

function isAimedClick(evt) {
    return (!evt || evt.button === undefined || evt.button === 0) && pointerLockedOnPress && !!document.pointerLockElement;
}
