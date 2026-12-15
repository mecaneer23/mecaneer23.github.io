const GALLERY_THEMES = {
    light: { text: "#333333", background: "#ffffff", card: "#e5e5e5", accent: "#73afeb", floor: "#cfcfd3", ceiling: "#f4f4f4" },
    dark: { text: "#ededee", background: "#30343F", card: "#1E2129", accent: "#0863bf", floor: "#1E2129", ceiling: "#3a3e4a" }
};
const GALLERY_FONT = '"Bahnschrift", "Arial", sans-serif';
const GALLERY_PIXELS_PER_METRE = 400;
const GALLERY_CARD_WIDTH = 1.1;
const GALLERY_SHADOW = 24;

function galleryTheme() {
    let scheme = null;
    try {
        scheme = localStorage.getItem("colorscheme");
    } catch (error) {
        scheme = null;
    }
    return GALLERY_THEMES[scheme === "dark" ? "dark" : "light"];
}

function roundedRect(ctx, x, y, width, height, radius) {
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + width, y, x + width, y + height, radius);
    ctx.arcTo(x + width, y + height, x, y + height, radius);
    ctx.arcTo(x, y + height, x, y, radius);
    ctx.arcTo(x, y, x + width, y, radius);
    ctx.closePath();
}

function wrapText(ctx, text, maxWidth) {
    const lines = [];
    let line = "";
    for (const word of String(text || "").split(/\s+/).filter(Boolean)) {
        const attempt = line ? line + " " + word : word;
        if (line && ctx.measureText(attempt).width > maxWidth) {
            lines.push(line);
            line = word;
        } else {
            line = attempt;
        }
    }
    if (line) lines.push(line);
    return lines;
}

function loadGalleryImage(url) {
    return new Promise((resolve) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => resolve(null);
        image.src = url;
    });
}

function drawPortfolioCard(project, image, theme) {
    const inner = 400;
    const pad = 26;
    const titleSize = 38;
    const textSize = 26;
    const width = inner + pad * 2;
    const measure = document.createElement("canvas").getContext("2d");
    measure.font = `bold ${titleSize}px ${GALLERY_FONT}`;
    const titleLines = wrapText(measure, project.title, inner);
    measure.font = `${textSize}px ${GALLERY_FONT}`;
    const textLines = wrapText(measure, project.description, inner);
    const imageHeight = image ? Math.round(inner * image.naturalHeight / image.naturalWidth) : 0;
    const titleTop = pad + imageHeight + (image ? 32 : 12);
    const titleHeight = titleLines.length * titleSize * 1.2;
    const textTop = titleTop + titleHeight + 32;
    const textHeight = textLines.length * textSize * 1.3;
    const languageHeight = project.language ? textSize * 1.6 : 0;
    const height = Math.ceil(textTop + textHeight + languageHeight + 26 + pad);

    const canvas = document.createElement("canvas");
    canvas.width = width + GALLERY_SHADOW * 2;
    canvas.height = height + GALLERY_SHADOW * 2;
    const ctx = canvas.getContext("2d");
    ctx.translate(GALLERY_SHADOW, GALLERY_SHADOW);
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.2)";
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 8;
    roundedRect(ctx, 0, 0, width, height, 39);
    ctx.fillStyle = theme.card;
    ctx.fill();
    ctx.restore();

    if (image) {
        ctx.save();
        roundedRect(ctx, pad, pad, inner, imageHeight, 13);
        ctx.clip();
        ctx.drawImage(image, pad, pad, inner, imageHeight);
        ctx.restore();
    }

    ctx.fillStyle = theme.text;
    ctx.textBaseline = "top";
    ctx.font = `bold ${titleSize}px ${GALLERY_FONT}`;
    titleLines.forEach((line, i) => ctx.fillText(line, pad, titleTop + i * titleSize * 1.2));
    ctx.font = `${textSize}px ${GALLERY_FONT}`;
    textLines.forEach((line, i) => ctx.fillText(line, pad, textTop + i * textSize * 1.3));

    if (project.language) {
        const y = textTop + textHeight + 10;
        ctx.beginPath();
        ctx.arc(pad + textSize * 0.5, y + textSize * 0.5, textSize * 0.5, 0, Math.PI * 2);
        ctx.fillStyle = project.languageColour || "gray";
        ctx.fill();
        ctx.fillStyle = theme.text;
        ctx.fillText(project.language, pad + textSize * 1.5, y);
    }
    return canvas;
}

function drawGalleryText(text, size, colour, weight) {
    const ctx = document.createElement("canvas").getContext("2d");
    ctx.font = `${weight} ${size}px ${GALLERY_FONT}`;
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(ctx.measureText(text).width) + 8;
    canvas.height = Math.ceil(size * 1.3);
    const draw = canvas.getContext("2d");
    draw.font = `${weight} ${size}px ${GALLERY_FONT}`;
    draw.fillStyle = colour;
    draw.textBaseline = "middle";
    draw.fillText(text, 4, canvas.height / 2);
    return canvas;
}

function canvasPlane(canvas, metresPerPixel) {
    const texture = new THREE.CanvasTexture(canvas);
    texture.anisotropy = 4;
    texture.encoding = THREE.sRGBEncoding;
    const geometry = new THREE.PlaneGeometry(canvas.width * metresPerPixel, canvas.height * metresPerPixel);
    const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true });
    return new THREE.Mesh(geometry, material);
}

async function fetchPortfolio(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error("portfolio " + response.status);
    const page = new DOMParser().parseFromString(await response.text(), "text/html");
    const sections = [];
    for (const container of page.querySelectorAll("main .portfolio-container")) {
        if (container.id === "most-recent-project-container") continue;
        let heading = container.previousElementSibling;
        while (heading && heading.tagName !== "H2") heading = heading.previousElementSibling;
        const projects = Array.from(container.querySelectorAll("a.portfolio-card")).map((card) => {
            const img = card.querySelector("img");
            return {
                href: new URL(card.getAttribute("href"), url).href,
                image: img ? new URL(img.getAttribute("src"), url).href : null,
                title: (card.querySelector("h2") || {}).textContent || "",
                description: (card.querySelector("p") || {}).textContent || ""
            };
        });
        sections.push({ heading: heading ? heading.textContent.trim() : "", projects });
    }
    const more = page.querySelector("main h3 a");
    return {
        sections,
        more: more ? { text: more.textContent.trim(), href: new URL(more.getAttribute("href"), url).href } : null
    };
}

async function fetchMostRecentProject(user) {
    const response = await fetch(`https://api.github.com/users/${user}/repos?per_page=100`);
    const repos = await response.json();
    if (!response.ok || !Array.isArray(repos) || repos.length === 0) return null;
    repos.sort((a, b) => new Date(b.pushed_at) - new Date(a.pushed_at));
    const repo = repos[0];
    let languageColour = "gray";
    try {
        const colours = await (await fetch("https://raw.githubusercontent.com/ozh/github-colors/master/colors.json")).json();
        if (colours[repo.language] && colours[repo.language].color) languageColour = colours[repo.language].color;
    } catch (error) {
        languageColour = "gray";
    }
    return { href: repo.html_url, title: repo.name, description: repo.description || "", language: repo.language, languageColour };
}

AFRAME.registerComponent("gallery-rail", {
    schema: {
        section: { type: "string", default: "0" },
        from: { type: "int", default: 0 },
        count: { type: "int", default: 0 },
        length: { type: "number", default: 0 },
        spacing: { type: "number", default: 1.45 }
    }
});

AFRAME.registerComponent("gallery-sign", {});

AFRAME.registerComponent("portfolio-gallery", {
    schema: {
        source: { type: "string", default: "../portfolio/" },
        user: { type: "string", default: "mecaneer23" },
        cursor: { type: "selector", default: "#crosshair" },
        reach: { type: "number", default: 3 },
        title: { type: "string", default: "Portfolio" }
    },
    init: function () {
        this.theme = galleryTheme();
        this.links = [];
        this.hovered = null;
        this.paintSurfaces();
        this.onClick = this.onClick.bind(this);
        document.addEventListener("click", this.onClick);
        this.build();
    },
    remove: function () {
        document.removeEventListener("click", this.onClick);
    },
    paintSurfaces: function () {
        const paint = (selector, colour) => {
            for (const el of this.el.querySelectorAll(selector)) el.setAttribute("material", { color: colour, roughness: 1 });
        };
        paint(".gallery-wall", this.theme.background);
        paint(".gallery-partition", this.theme.background);
        paint(".gallery-floor", this.theme.floor);
        paint(".gallery-ceiling", this.theme.ceiling);
    },
    build: async function () {
        const source = new URL(this.data.source, window.location.href).href;
        this.addSign();
        let portfolio;
        try {
            portfolio = await fetchPortfolio(source);
        } catch (error) {
            return;
        }
        for (const rail of this.el.querySelectorAll("[gallery-rail]")) {
            const config = rail.getAttribute("gallery-rail");
            if (config.section === "featured") continue;
            const section = portfolio.sections[Number(config.section)];
            if (!section) continue;
            const projects = section.projects.slice(config.from, config.from + config.count);
            this.addHeading(rail, section.heading, 1.0);
            this.hang(rail, projects, config);
        }
        const featuredRail = this.el.querySelector('[gallery-rail*="featured"]');
        if (!featuredRail) return;
        if (portfolio.more) this.addLink(featuredRail, portfolio.more, -0.85);
        let recent = null;
        try {
            recent = await fetchMostRecentProject(this.data.user);
        } catch (error) {
            recent = null;
        }
        if (!recent) return;
        this.addHeading(featuredRail, "Most Recent Project", 1.0);
        this.hang(featuredRail, [recent], { length: GALLERY_CARD_WIDTH, spacing: GALLERY_CARD_WIDTH });
    },
    hang: function (rail, projects, config) {
        const spacing = Math.min(config.spacing, config.length / Math.max(1, projects.length));
        projects.forEach(async (project, i) => {
            const image = project.image ? await loadGalleryImage(project.image) : null;
            const canvas = drawPortfolioCard(project, image, this.theme);
            const metresPerPixel = GALLERY_CARD_WIDTH / (canvas.width - GALLERY_SHADOW * 2);
            const el = document.createElement("a-entity");
            el.setAttribute("position", { x: (i - (projects.length - 1) / 2) * spacing, y: 0, z: 0.02 });
            el.addEventListener("loaded", () => el.setObject3D("mesh", canvasPlane(canvas, metresPerPixel)), { once: true });
            rail.appendChild(el);
            this.links.push({ el, href: project.href });
        });
    },
    addHeading: function (rail, text, height) {
        const canvas = drawGalleryText(text, 64, this.theme.text, "bold");
        const el = document.createElement("a-entity");
        el.setAttribute("position", { x: 0, y: height, z: 0.02 });
        el.addEventListener("loaded", () => el.setObject3D("mesh", canvasPlane(canvas, 0.2 / 64)), { once: true });
        rail.appendChild(el);
    },
    addLink: function (rail, link, height) {
        const canvas = drawGalleryText(link.text, 48, this.theme.accent, "bold");
        const el = document.createElement("a-entity");
        el.setAttribute("position", { x: 0, y: height, z: 0.02 });
        el.addEventListener("loaded", () => el.setObject3D("mesh", canvasPlane(canvas, 0.14 / 48)), { once: true });
        rail.appendChild(el);
        this.links.push({ el, href: link.href });
    },
    addSign: function () {
        const sign = this.el.querySelector("[gallery-sign]");
        if (!sign) return;
        const canvas = drawGalleryText(this.data.title, 96, "#2f3440", "bold");
        sign.addEventListener("loaded", () => sign.setObject3D("mesh", canvasPlane(canvas, 0.3 / 96)), { once: true });
        if (sign.hasLoaded) sign.setObject3D("mesh", canvasPlane(canvas, 0.3 / 96));
    },
    linkUnderCrosshair: function () {
        const cursor = this.data.cursor;
        const raycaster = cursor && cursor.components.raycaster;
        if (!raycaster) return null;
        const nearest = raycaster.intersections[0];
        if (!nearest || nearest.distance > this.data.reach) return null;
        let target = nearest.object;
        while (target) {
            const link = this.links.find((entry) => entry.el.object3D === target);
            if (link) return link;
            target = target.parent;
        }
        return null;
    },
    onClick: function (evt) {
        if (evt.button !== 0 || !document.pointerLockElement) return;
        const link = this.linkUnderCrosshair();
        if (!link) return;
        window.open(link.href, "_blank", "noopener");
    },
    tick: function () {
        const link = this.linkUnderCrosshair();
        if (link === this.hovered) return;
        if (this.hovered) this.hovered.el.object3D.scale.set(1, 1, 1);
        if (link) link.el.object3D.scale.set(1.04, 1.04, 1);
        this.hovered = link;
    }
});
