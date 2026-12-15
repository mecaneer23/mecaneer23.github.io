const RESUME_CARD_WIDTH = 1.8;
const RESUME_CARD_PIXELS = 720;

function cleanText(node) {
    return node ? node.textContent.replace(/\s+/g, " ").trim() : "";
}

async function fetchResume(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error("about " + response.status);
    const page = new DOMParser().parseFromString(await response.text(), "text/html");
    const absolute = (value) => new URL(value, url).href;
    const header = page.querySelector("main .hr ~ .justify-apart");
    const titleLink = header && header.querySelector("h2 a");
    const button = header && header.querySelector("a.button");
    const resume = {
        title: titleLink ? { text: cleanText(titleLink), href: absolute(titleLink.getAttribute("href")) } : null,
        motto: cleanText(header && header.querySelector(".motto")),
        button: button ? { text: cleanText(button), href: absolute(button.getAttribute("href")) } : null,
        sections: [],
        skills: null
    };
    let section = null;
    for (const child of page.querySelectorAll("main .hr ~ .resume-container > *")) {
        if (child.classList.contains("resume-header")) {
            section = { heading: cleanText(child), cards: [] };
            resume.sections.push(section);
            continue;
        }
        if (!child.classList.contains("resume-card")) continue;
        if (child.classList.contains("resume-skills")) {
            resume.skills = { heading: section ? section.heading : "Skills", items: Array.from(child.querySelectorAll("li")).map(cleanText) };
            if (section && section.cards.length === 0) resume.sections.pop();
            continue;
        }
        const content = child.querySelector(":scope > div");
        const blocks = [];
        for (const node of content ? content.children : []) {
            if (node.tagName === "H4") blocks.push({ type: "heading", text: cleanText(node) });
            if (node.tagName === "UL") blocks.push({ type: "list", items: Array.from(node.querySelectorAll("li")).map(cleanText) });
        }
        const more = child.querySelector("a.see-more");
        const card = {
            title: cleanText(child.querySelector("h3")),
            subtext: cleanText(child.querySelector(".resume-subtext")),
            blocks,
            images: Array.from(child.querySelectorAll("img")).map((img) => absolute(img.getAttribute("src"))),
            more: more ? { text: cleanText(more), href: absolute(more.getAttribute("href")) } : null
        };
        if (section) section.cards.push(card);
    }
    return resume;
}

function drawResumeCard(card, images, theme, flip) {
    const width = RESUME_CARD_PIXELS;
    const pad = 28;
    const radius = 14;
    const hasSide = images.length > 0 || card.more;
    const sideWidth = hasSide ? 250 : 0;
    const gap = hasSide ? 30 : 0;
    const textWidth = width - pad * 2 - sideWidth - gap;
    const fonts = {
        title: { font: `bold 30px ${GALLERY_FONT}`, line: 37 },
        subtext: { font: `22px ${GALLERY_FONT}`, line: 29 },
        heading: { font: `bold 23px ${GALLERY_FONT}`, line: 30 },
        item: { font: `21px ${GALLERY_FONT}`, line: 28 }
    };
    const measure = document.createElement("canvas").getContext("2d");
    const ops = [];
    let y = pad;
    const addLines = (kind, text, x, maxWidth, colour, bullet) => {
        measure.font = fonts[kind].font;
        wrapText(measure, text, maxWidth).forEach((line, i) => {
            ops.push({ kind, text: line, x, y, colour, bullet: bullet && i === 0 });
            y += fonts[kind].line;
        });
    };
    addLines("title", card.title, 0, textWidth, theme.text);
    y += 6;
    if (card.subtext) addLines("subtext", card.subtext, 0, textWidth, theme.gray);
    for (const block of card.blocks) {
        y += 8;
        if (block.type === "heading") addLines("heading", block.text, 0, textWidth, theme.text);
        else block.items.forEach((item) => {
            addLines("item", item, 22, textWidth - 22, theme.text, true);
            y += 3;
        });
    }
    const textHeight = y;

    const placed = images.map((image) => ({ image, height: Math.round(sideWidth * image.naturalHeight / image.naturalWidth) }));
    let sideHeight = placed.reduce((sum, entry) => sum + entry.height, 0) + Math.max(0, placed.length - 1) * 18;
    measure.font = `bold 22px ${GALLERY_FONT}`;
    const buttonHeight = card.more ? 52 : 0;
    if (card.more) sideHeight += (placed.length ? 18 : 0) + buttonHeight;

    const height = Math.ceil(Math.max(textHeight - pad, sideHeight) + pad * 2);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    roundedRect(ctx, 0, 0, width, height, radius);
    ctx.fillStyle = theme.card;
    ctx.fill();

    const textX = flip ? pad + sideWidth + gap : pad;
    const sideX = flip ? pad : width - pad - sideWidth;
    ctx.textBaseline = "top";
    for (const op of ops) {
        ctx.font = fonts[op.kind].font;
        ctx.fillStyle = op.colour;
        if (op.bullet) ctx.fillText("•", textX + 4, op.y);
        ctx.fillText(op.text, textX + op.x, op.y);
    }

    let sideY = (height - sideHeight) / 2;
    for (const entry of placed) {
        ctx.save();
        roundedRect(ctx, sideX, sideY, sideWidth, entry.height, radius);
        ctx.clip();
        ctx.drawImage(entry.image, sideX, sideY, sideWidth, entry.height);
        ctx.restore();
        sideY += entry.height + 18;
    }
    if (card.more) {
        ctx.font = `bold 22px ${GALLERY_FONT}`;
        const buttonWidth = Math.min(sideWidth, ctx.measureText(card.more.text).width + 28);
        const buttonX = sideX + (sideWidth - buttonWidth) / 2;
        roundedRect(ctx, buttonX, sideY, buttonWidth, buttonHeight, 13);
        ctx.fillStyle = theme.accent;
        ctx.fill();
        ctx.fillStyle = theme.text;
        ctx.textBaseline = "middle";
        ctx.textAlign = "center";
        ctx.fillText(card.more.text, buttonX + buttonWidth / 2, sideY + buttonHeight / 2);
        ctx.textAlign = "left";
    }
    return canvas;
}

function drawSkills(items, theme) {
    const width = 960;
    const pad = 30;
    const size = 26;
    const line = 38;
    const ctx = document.createElement("canvas").getContext("2d");
    ctx.font = `${size}px ${GALLERY_FONT}`;
    const separator = " ◆ ";
    const lines = [];
    let current = "";
    items.forEach((item, i) => {
        const piece = item + (i < items.length - 1 ? separator : "");
        if (current && ctx.measureText(current + piece).width > width - pad * 2) {
            lines.push(current.trim());
            current = piece;
        } else {
            current += piece;
        }
    });
    if (current) lines.push(current.trim());
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = lines.length * line + pad * 2;
    const draw = canvas.getContext("2d");
    roundedRect(draw, 0, 0, canvas.width, canvas.height, 14);
    draw.fillStyle = theme.card;
    draw.fill();
    draw.font = `${size}px ${GALLERY_FONT}`;
    draw.fillStyle = theme.text;
    draw.textAlign = "center";
    draw.textBaseline = "top";
    lines.forEach((text, i) => draw.fillText(text, width / 2, pad + i * line + 6));
    return canvas;
}

AFRAME.registerComponent("resume-room", {
    ...WALL_LINK_METHODS,
    schema: {
        source: { type: "string", default: "../about/" },
        cursor: { type: "selector", default: "#crosshair" },
        player: { type: "selector", default: "#camera-rig" },
        reach: { type: "number", default: 3 },
        maxCardHeight: { type: "number", default: 2.7 },
        buildBeyondX: { type: "number", default: 2 }
    },
    init: function () {
        this.theme = galleryTheme();
        this.initLinks();
        this.built = false;
        const paint = (selector, colour) => {
            for (const el of this.el.querySelectorAll(selector)) el.setAttribute("material", { color: colour, roughness: 1 });
        };
        paint(".gallery-wall", this.theme.background);
        paint(".gallery-floor", this.theme.floor);
        paint(".gallery-ceiling", this.theme.ceiling);
    },
    remove: function () {
        this.removeLinks();
    },
    build: async function () {
        let resume;
        try {
            resume = await fetchResume(new URL(this.data.source, window.location.href).href);
        } catch (error) {
            return;
        }
        let cardIndex = 0;
        for (const rail of this.el.querySelectorAll("[gallery-rail]")) {
            const config = rail.getAttribute("gallery-rail");
            if (config.section === "title") this.buildTitle(rail, resume);
            else if (config.section === "skills") this.buildSkills(rail, resume.skills);
            else {
                const section = resume.sections[Number(config.section)];
                if (!section) continue;
                this.hangCards(rail, section, { ...config, maxHeight: this.data.maxCardHeight }, cardIndex);
                cardIndex += section.cards.length;
            }
        }
    },
    place: function (rail, object, x, y, href) {
        const el = document.createElement("a-entity");
        el.setAttribute("position", { x, y, z: href === undefined ? 0.002 : -0.015 });
        attachObject(el, object);
        rail.appendChild(el);
        if (href) this.links.push({ el, href });
        return el;
    },
    addHeading: function (rail, text, y) {
        const canvas = drawGalleryText(text, 64, this.theme.text, "bold", this.theme.accent);
        this.place(rail, canvasPlane(canvas, 0.2 / 64), 0, y + canvas.height * (0.2 / 64) / 2);
    },
    hangCards: async function (rail, section, config, offset) {
        const cards = section.cards;
        const spacing = Math.min(config.spacing, config.length / Math.max(1, cards.length));
        const heights = await Promise.all(cards.map(async (card, i) => {
            const images = (await Promise.all(card.images.map(loadGalleryImage))).filter(Boolean);
            const canvas = drawResumeCard(card, images, this.theme, (offset + i) % 2 === 1);
            const metresPerPixel = Math.min(RESUME_CARD_WIDTH / canvas.width, config.maxHeight / canvas.height);
            const x = (i - (cards.length - 1) / 2) * spacing;
            this.place(rail, wallSlab(canvas, metresPerPixel, 14, this.theme.card), x, 0, card.more ? card.more.href : null);
            return canvas.height * metresPerPixel;
        }));
        this.addHeading(rail, section.heading, Math.max(0, ...heights) / 2 + 0.1);
    },
    buildTitle: function (rail, resume) {
        if (resume.title) {
            const canvas = drawGalleryText(resume.title.text, 96, this.theme.text, "bold");
            const el = this.place(rail, canvasPlane(canvas, 0.3 / 96), 0, 0.4);
            this.links.push({ el, href: resume.title.href });
        }
        if (resume.motto) {
            const canvas = drawGalleryText(resume.motto, 44, this.theme.gray, "italic");
            this.place(rail, canvasPlane(canvas, 0.14 / 44), 0, 0);
        }
        if (resume.button) {
            const canvas = drawGalleryButton(resume.button.text, 40, this.theme.accent, this.theme.text);
            this.place(rail, wallSlab(canvas, 0.13 / 40, 24, this.theme.accent), 0, -0.45, resume.button.href);
        }
    },
    buildSkills: function (rail, skills) {
        if (!skills) return;
        const canvas = drawSkills(skills.items, this.theme);
        const metresPerPixel = 2.4 / canvas.width;
        this.place(rail, wallSlab(canvas, metresPerPixel, 14, this.theme.card), 0, 0, null);
        this.addHeading(rail, skills.heading, canvas.height * metresPerPixel / 2 + 0.1);
    },
    tick: function () {
        if (!this.built) {
            const player = this.data.player;
            if (!player || player.object3D.position.x < this.data.buildBeyondX) return;
            this.built = true;
            this.build();
        }
        this.tickLinks();
    }
});
