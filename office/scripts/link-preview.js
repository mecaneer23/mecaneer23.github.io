const linkPreview = (() => {
    const owners = new Map();
    let anchor = null;
    let shown = null;
    let restoreFocus = null;

    const ensureAnchor = () => {
        if (anchor) return anchor;
        anchor = document.createElement("a");
        anchor.id = "link-preview";
        anchor.tabIndex = -1;
        anchor.setAttribute("aria-hidden", "true");
        anchor.textContent = "​";
        Object.assign(anchor.style, {
            position: "fixed",
            left: "0",
            top: "0",
            width: "1px",
            height: "1px",
            overflow: "hidden",
            opacity: "0",
            outline: "none",
            pointerEvents: "none"
        });
        anchor.addEventListener("keydown", (evt) => {
            if (evt.key === "Enter") evt.preventDefault();
        });
        anchor.addEventListener("click", (evt) => evt.preventDefault());
        anchor.addEventListener("blur", () => {
            if (shown) shown = null;
        });
        document.body.appendChild(anchor);
        return anchor;
    };

    const show = (href) => {
        const el = ensureAnchor();
        if (shown === href && document.activeElement === el) return;
        if (document.activeElement !== el) restoreFocus = document.activeElement;
        el.href = href;
        shown = href;
        el.focus({ preventScroll: true });
    };

    const hide = () => {
        if (!anchor || document.activeElement !== anchor) {
            shown = null;
            return;
        }
        shown = null;
        anchor.removeAttribute("href");
        const target = restoreFocus && restoreFocus.isConnected ? restoreFocus : document.querySelector("a-scene");
        restoreFocus = null;
        if (target && target.focus) target.focus({ preventScroll: true });
        else anchor.blur();
    };

    const refresh = () => {
        let href = null;
        for (const value of owners.values()) href = value;
        if (href) show(href);
        else hide();
    };

    return {
        set: (owner, href) => {
            if (href) {
                owners.delete(owner);
                owners.set(owner, href);
            } else {
                if (!owners.has(owner)) return;
                owners.delete(owner);
            }
            refresh();
        }
    };
})();

function setLinkPreview(owner, href) {
    linkPreview.set(owner, href);
}
