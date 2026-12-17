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
    const resume = {
        title: titleLink ? { text: cleanText(titleLink), href: absolute(titleLink.getAttribute("href")) } : null,
        motto: cleanText(header && header.querySelector(".motto")),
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
        const card = {
            title: cleanText(child.querySelector("h3")),
            subtext: cleanText(child.querySelector(".resume-subtext")),
            blocks,
            images: Array.from(child.querySelectorAll("img")).map((img) => absolute(img.getAttribute("src")))
        };
        if (section) section.cards.push(card);
    }
    return resume;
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

const RESUME_ROOM = {
    galleryDoorInset: 1.6,
    galleryDoorReserve: 3.0,
    westX: -5.86,
    northZ: -5.3,
    doorSouthZ: -0.3,
    minWidth: 11.91,
    minDepth: 10.6,
    wallThickness: 0.1,
    railInset: 0.02,
    titleRailY: 1.45,
    cornerMargin: 0.4,
    lightSpacing: 6,
    aisleNear: 4.2,
    aisleFar: 2.5,
    minPartition: 8.7,
    partitionFace: 0.11,
    partitionEnd: 0.3
};

function resumeCardEntries(card) {
    return [
        { kind: "title", text: card.title },
        { kind: "sub", text: card.subtext, space: 4 }
    ];
}

AFRAME.registerComponent("resume-room", {
    ...WALL_LINK_METHODS,
    schema: {
        source: { type: "string", default: "../about/" },
        cursor: { type: "selector", default: "#crosshair" },
        reach: { type: "number", default: 3 },
        walls: { type: "array", default: ["north", "inner", "south", "south"] }
    },
    init: function () {
        this.theme = galleryTheme();
        this.initLinks();
        const paint = (selector, colour) => {
            for (const el of this.el.querySelectorAll(selector)) el.setAttribute("material", { color: colour, roughness: 1 });
        };
        paint(".gallery-wall", this.theme.background);
        paint(".gallery-floor", this.theme.floor);
        paint(".gallery-ceiling", this.theme.ceiling);
        this.build();
    },
    remove: function () {
        this.removeLinks();
    },
    part: function (name) {
        return this.el.querySelector(`[data-room-part="${name}"]`);
    },
    setBox: function (name, position, size) {
        const el = this.part(name);
        if (!el) return;
        el.setAttribute("position", position);
        el.setAttribute("width", size.width);
        el.setAttribute("depth", size.depth);
        const collider = el.components.collider;
        if (collider) collider.stale = true;
    },
    makePiece: async function (card) {
        const images = await galleryImages(card.images);
        if (!images.length) return null;
        const piece = buildArtPiece(images, resumeCardEntries(card), this.theme);
        if (card.blocks.length) piece.details = card;
        return piece;
    },
    build: async function () {
        let resume;
        try {
            resume = await fetchResume(new URL(this.data.source, window.location.href).href);
        } catch (error) {
            return;
        }
        await Promise.all(resume.sections.map(async (section) => {
            section.pieces = (await Promise.all(section.cards.map((card) => this.makePiece(card)))).filter(Boolean);
        }));
        const walls = { north: [], far: [], south: [], innerSouth: [], innerNorth: [] };
        resume.sections.forEach((section, index) => {
            if (!section.pieces.length) return;
            const wall = this.data.walls[index];
            if (wall === "inner") {
                const half = Math.ceil(section.pieces.length / 2);
                walls.innerSouth.push({ heading: section.heading, pieces: section.pieces.slice(0, half) });
                if (section.pieces.length > half) walls.innerNorth.push({ heading: section.heading, pieces: section.pieces.slice(half) });
                return;
            }
            walls[walls[wall] ? wall : "south"].push(section);
        });
        const row = (sections) => sections.length ? artRowLength(sections.map((section) => section.pieces)) : 0;
        const need = (sections) => sections.length ? row(sections) + 2 * RESUME_ROOM.cornerMargin : 0;
        const r = RESUME_ROOM;
        const hasPartition = walls.innerSouth.length > 0;
        const partitionNeed = hasPartition ? Math.max(r.minPartition, Math.max(row(walls.innerSouth), row(walls.innerNorth)) + 2 * r.partitionEnd) + r.aisleNear + r.aisleFar : 0;
        const reserve = document.querySelector("[gallery-wing]") ? r.galleryDoorReserve : 0;
        const width = Math.max(r.minWidth, need(walls.north) + reserve, need(walls.south) + reserve, partitionNeed);
        const depth = Math.max(r.minDepth, need(walls.far));
        const x0 = r.westX, z0 = r.northZ, x1 = x0 + width, z1 = z0 + depth;
        this.layout(x0, z0, x1, z1, hasPartition);
        const rail = (position, rotation) => {
            const el = document.createElement("a-entity");
            el.setAttribute("position", position);
            el.setAttribute("rotation", { x: 0, y: rotation, z: 0 });
            this.el.appendChild(el);
            return el;
        };
        const hang = (el, sections) => this.hangRow(el, sections.map((section) => section.pieces), (i) => sections[i].heading);
        hang(rail({ x: (x0 + x1 - reserve) / 2, y: GALLERY_RAIL_Y, z: z0 + r.railInset }, 0), walls.north);
        hang(rail({ x: x1 - r.railInset, y: GALLERY_RAIL_Y, z: (z0 + z1) / 2 }, -90), walls.far);
        hang(rail({ x: (x0 + x1 - reserve) / 2, y: GALLERY_RAIL_Y, z: z1 - r.railInset }, 180), walls.south);
        if (hasPartition) {
            const px = x0 + r.aisleNear + (width - r.aisleNear - r.aisleFar) / 2;
            const pz = (z0 + z1) / 2;
            hang(rail({ x: px, y: GALLERY_RAIL_Y, z: pz + r.partitionFace }, 0), walls.innerSouth);
            hang(rail({ x: px, y: GALLERY_RAIL_Y, z: pz - r.partitionFace }, 180), walls.innerNorth);
        }
        for (const titleRail of this.el.querySelectorAll("[gallery-rail]")) {
            const config = titleRail.getAttribute("gallery-rail");
            if (config.section === "title") this.buildTitle(titleRail, resume);
            else if (config.section === "skills") this.buildSkills(titleRail, resume.skills);
        }
    },
    layout: function (x0, z0, x1, z1, hasPartition) {
        const r = RESUME_ROOM, t = r.wallThickness;
        const width = x1 - x0, depth = z1 - z0;
        const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
        const outerWidth = width + 2 * t, outerDepth = depth + 2 * t;
        this.setBox("floor", { x: cx, y: -0.4, z: cz }, { width: outerWidth, depth: outerDepth });
        this.setBox("ceiling", { x: cx, y: 3.65, z: cz }, { width: outerWidth, depth: outerDepth });
        this.setBox("north", { x: cx, y: 1.6, z: z0 - t / 2 }, { width: outerWidth, depth: t });
        this.setBox("south", { x: cx, y: 1.6, z: z1 + t / 2 }, { width: outerWidth, depth: t });
        this.setBox("far", { x: x1 + t / 2, y: 1.6, z: cz }, { width: t, depth: outerDepth });
        const westSouthLength = z1 + t - r.doorSouthZ;
        this.setBox("west-south", { x: x0 - t / 2, y: 1.6, z: r.doorSouthZ + westSouthLength / 2 }, { width: t, depth: westSouthLength });
        const partition = this.part("partition");
        if (partition) {
            partition.setAttribute("visible", hasPartition);
            if (hasPartition) {
                const length = width - r.aisleNear - r.aisleFar;
                partition.setAttribute("position", { x: x0 + r.aisleNear + length / 2, y: 1.1, z: cz });
                partition.setAttribute("width", length);
                if (partition.components.collider) partition.components.collider.stale = true;
            } else {
                partition.removeAttribute("collider");
            }
        }
        const titleRail = this.part("title-rail");
        if (titleRail) titleRail.setAttribute("position", { x: x0 + 0.02, y: r.titleRailY, z: (r.doorSouthZ + z1) / 2 });
        const lights = [...this.el.querySelectorAll(":scope > .ceiling-light")];
        const rows = hasPartition ? [z0 + depth / 4, z1 - depth / 4] : [cz];
        const perRow = Math.max(2, Math.ceil(width / r.lightSpacing));
        while (lights.length < perRow * rows.length) {
            const copy = lights[0].cloneNode(true);
            this.el.appendChild(copy);
            lights.push(copy);
        }
        lights.forEach((light, i) => {
            const column = i % perRow;
            light.setAttribute("position", { x: cx + (column - (perRow - 1) / 2) * (width / perRow), y: 3.6, z: rows[Math.floor(i / perRow)] });
        });
        if (typeof requestShadowUpdate === "function") requestShadowUpdate(2);
        this.bounds = { x0, z0, x1, z1, t, doorX: x1 - r.galleryDoorInset };
        this.el.emit("room-layout", this.bounds, false);
    },
    place: function (rail, object, x, y, href) {
        const el = document.createElement("a-entity");
        el.setAttribute("position", { x, y, z: href === undefined ? 0.002 : -0.015 });
        attachObject(el, object);
        rail.appendChild(el);
        if (href) this.links.push({ el, href });
        return el;
    },
    buildTitle: function (rail, resume) {
        if (resume.title) {
            const canvas = drawGalleryText(resume.title.text, 96, this.theme.text, "bold");
            const el = this.place(rail, canvasPlane(canvas, 0.3 / 96), 0, 0.2);
            this.links.push({ el, href: resume.title.href });
        }
        if (resume.motto) {
            const canvas = drawGalleryText(resume.motto, 44, this.theme.gray, "italic");
            this.place(rail, canvasPlane(canvas, 0.14 / 44), 0, -0.2);
        }
    },
    buildSkills: function (rail, skills) {
        if (!skills) return;
        const canvas = drawSkills(skills.items, this.theme);
        const metresPerPixel = 2.4 / canvas.width;
        this.place(rail, wallSlab(canvas, metresPerPixel, 14, this.theme.card), 0, 0, null);
        this.addHeading(rail, skills.heading, 0, canvas.height * metresPerPixel / 2 + 0.1);
    },
    tick: function () {
        this.tickLinks();
    }
});
