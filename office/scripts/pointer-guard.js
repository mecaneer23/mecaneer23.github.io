let pointerLockedOnPress = false;

document.addEventListener("mousedown", () => {
    pointerLockedOnPress = !!document.pointerLockElement;
}, true);

function isAimedClick(evt) {
    if (evt && !(evt instanceof MouseEvent)) return false;
    return (!evt || evt.button === 0) && pointerLockedOnPress && !!document.pointerLockElement;
}
