const GALLERY_THEMES = {
    light: { text: "#333333", gray: "#4a4a4a", background: "#cfcfd3", card: "#e5e5e5", accent: "#73afeb", floor: "#b1b1b6", ceiling: "#f4f4f4" },
    dark: { text: "#ededee", gray: "#b2b2b2", background: "#30343F", card: "#1E2129", accent: "#0863bf", floor: "#1E2129", ceiling: "#3a3e4a" }
};
const GALLERY_FONT = '"Bahnschrift", "Arial", sans-serif';
const WALL_ITEM_DEPTH = 0.03;
const GALLERY_RAIL_Y = 1.25;
const GALLERY_FLOOR_OFFSET = -1.55;
const GALLERY_FALLBACK_IMAGE = "VNB Low Poly Office Set V1.1.0/Textures/gearsNoBackground.png";
const ART_FRAME = { colour: "#1d1d1f", mat: "#f4f1ea", border: 0.05, matWidth: 0.07, depth: 0.045 };
const ART_MAIN_BOX = { width: 1.3, height: 1.0 };
const ART_EXTRA_WIDTH = 0.6;
const ART_PLACARD_WIDTH = 0.38;
const ART_PLACARD_GAP = 0.08;
const ART_PLACARD_TOP = 0.1;
const ART_PIECE_GAP = 0.5;
const ART_SECTION_GAP = 0.9;
const ART_FEATURED_WIDTH = 1.3;
const ART_TEXT_FONTS = {
    title: { weight: "bold", size: 26, line: 32 },
    sub: { weight: "", size: 19, line: 25, muted: true },
    body: { weight: "", size: 19, line: 25 }
};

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

const GALLERY_IMAGE_MAX = 1024;
const GALLERY_IMAGE_CONCURRENCY = 4;
const galleryImageQueue = [];
let galleryImagesLoading = 0;

function loadImageElement(url) {
    return new Promise((resolve) => {
        const image = new Image();
        image.crossOrigin = "anonymous";
        image.decoding = "async";
        image.onload = () => resolve(image);
        image.onerror = () => resolve(null);
        image.src = url;
    });
}

async function decodeGalleryImage(url) {
    if (typeof createImageBitmap !== "function") return loadImageElement(url);
    try {
        const response = await fetch(url, { mode: "cors", priority: "low" });
        if (!response.ok) return null;
        const full = await createImageBitmap(await response.blob());
        const scale = Math.min(1, GALLERY_IMAGE_MAX / Math.max(full.width, full.height));
        let bitmap = full;
        if (scale < 1) {
            bitmap = await createImageBitmap(full, {
                resizeWidth: Math.max(1, Math.round(full.width * scale)),
                resizeHeight: Math.max(1, Math.round(full.height * scale)),
                resizeQuality: "high"
            });
            full.close();
        }
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        canvas.getContext("2d").drawImage(bitmap, 0, 0);
        bitmap.close();
        return canvas;
    } catch (error) {
        return loadImageElement(url);
    }
}

function pumpGalleryImages() {
    while (galleryImagesLoading < GALLERY_IMAGE_CONCURRENCY && galleryImageQueue.length) {
        const job = galleryImageQueue.shift();
        galleryImagesLoading++;
        decodeGalleryImage(job.url).then(job.resolve, () => job.resolve(null)).finally(() => {
            galleryImagesLoading--;
            pumpGalleryImages();
        });
    }
}

function loadGalleryImage(url) {
    if (!url) return Promise.resolve(null);
    return new Promise((resolve) => {
        galleryImageQueue.push({ url, resolve });
        pumpGalleryImages();
    });
}

function drawGalleryText(text, size, colour, weight, underline) {
    const ctx = document.createElement("canvas").getContext("2d");
    ctx.font = `${weight} ${size}px ${GALLERY_FONT}`;
    const textWidth = Math.ceil(ctx.measureText(text).width);
    const canvas = document.createElement("canvas");
    canvas.width = textWidth + 8;
    canvas.height = Math.ceil(size * 1.45);
    const draw = canvas.getContext("2d");
    draw.font = `${weight} ${size}px ${GALLERY_FONT}`;
    draw.fillStyle = colour;
    draw.textBaseline = "middle";
    draw.fillText(text, 4, size * 0.65);
    if (underline) {
        draw.fillStyle = underline;
        draw.fillRect(4, size * 1.2, textWidth, Math.max(2, size * 0.07));
    }
    return canvas;
}

function galleryFallbackImage() {
    if (!galleryFallbackPromise) galleryFallbackPromise = loadGalleryImage(GALLERY_FALLBACK_IMAGE);
    return galleryFallbackPromise;
}

async function galleryImages(urls) {
    const images = (await Promise.all(urls.map(loadGalleryImage))).filter(Boolean);
    if (images.length) return images;
    const fallback = await galleryFallbackImage();
    return fallback ? [fallback] : [];
}

function drawTextCard(entries, theme, width, scale = 1) {
    const pad = 18 * scale;
    const inner = width - pad * 2;
    const measure = document.createElement("canvas").getContext("2d");
    const ops = [];
    let y = pad;
    for (const entry of entries) {
        if (!entry.text) continue;
        const style = ART_TEXT_FONTS[entry.kind];
        const font = `${style.weight} ${style.size * scale}px ${GALLERY_FONT}`;
        const line = style.line * scale;
        const indent = entry.dot ? 26 * scale : 0;
        y += (entry.space || 0) * scale;
        measure.font = font;
        wrapText(measure, entry.text, inner - indent).forEach((text, i) => {
            ops.push({ font, text, x: pad + indent, y, colour: style.muted ? theme.gray : theme.text, dot: i === 0 ? entry.dot : null, size: line, radius: 8 * scale });
            y += line;
        });
    }
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = Math.ceil(y + pad - 4 * scale);
    const ctx = canvas.getContext("2d");
    roundedRect(ctx, 0, 0, canvas.width, canvas.height, 10);
    ctx.fillStyle = theme.card;
    ctx.fill();
    ctx.textBaseline = "top";
    for (const op of ops) {
        ctx.font = op.font;
        ctx.fillStyle = op.colour;
        if (op.dot) {
            ctx.beginPath();
            ctx.arc(op.x - op.radius * 2, op.y + op.size * 0.4, op.radius, 0, Math.PI * 2);
            ctx.fillStyle = op.dot;
            ctx.fill();
            ctx.fillStyle = op.colour;
        }
        ctx.fillText(op.text, op.x, op.y);
    }
    return canvas;
}

function imageSize(image) {
    return { width: image.naturalWidth || image.width, height: image.naturalHeight || image.height };
}

function imageTexture(image, maxPixels = 1024) {
    const size = imageSize(image);
    const scale = Math.min(1, maxPixels / Math.max(size.width, size.height));
    let source = image;
    if (scale < 1) {
        source = document.createElement("canvas");
        source.width = Math.round(size.width * scale);
        source.height = Math.round(size.height * scale);
        source.getContext("2d").drawImage(image, 0, 0, source.width, source.height);
    }
    const texture = new THREE.Texture(source);
    texture.encoding = THREE.sRGBEncoding;
    texture.anisotropy = 4;
    texture.needsUpdate = true;
    return texture;
}

function framedPicture(image, box) {
    const f = ART_FRAME;
    const size = imageSize(image);
    const scale = Math.min(box.width / size.width, box.height / size.height);
    const innerWidth = size.width * scale;
    const innerHeight = size.height * scale;
    const width = innerWidth + 2 * (f.border + f.matWidth);
    const height = innerHeight + 2 * (f.border + f.matWidth);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(width, height, f.depth), new THREE.MeshStandardMaterial({ color: f.colour, roughness: 0.6 }));
    frame.position.z = f.depth / 2;
    const mat = new THREE.Mesh(new THREE.PlaneGeometry(width - 2 * f.border, height - 2 * f.border), new THREE.MeshStandardMaterial({ color: f.mat, roughness: 1 }));
    mat.position.z = f.depth + 0.003;
    mat.material.polygonOffset = true;
    mat.material.polygonOffsetFactor = 0;
    mat.material.polygonOffsetUnits = -2;
    const picture = new THREE.Mesh(new THREE.PlaneGeometry(innerWidth, innerHeight), new THREE.MeshBasicMaterial({ map: imageTexture(image), transparent: true }));
    picture.position.z = f.depth + 0.006;
    picture.material.polygonOffset = true;
    picture.material.polygonOffsetFactor = 0;
    picture.material.polygonOffsetUnits = -4;
    const group = new THREE.Group();
    group.add(frame, mat, picture);
    return { group, width, height };
}

function buildArtPiece(images, placardEntries, theme) {
    const f = ART_FRAME;
    const group = new THREE.Group();
    const main = framedPicture(images[0], ART_MAIN_BOX);
    const extras = images.slice(1);
    const extraGap = 0.08;
    let extrasWidth = 0;
    const extraFrames = [];
    if (extras.length) {
        const slot = (main.height - extraGap * (extras.length - 1)) / extras.length;
        const innerBox = { width: ART_EXTRA_WIDTH - 2 * (f.border + f.matWidth), height: Math.max(0.15, slot - 2 * (f.border + f.matWidth)) };
        for (const image of extras) {
            const picture = framedPicture(image, innerBox);
            extraFrames.push(picture);
            extrasWidth = Math.max(extrasWidth, picture.width);
        }
    }
    const extrasSpan = extrasWidth ? extrasWidth + 0.1 : 0;
    const width = extrasSpan + main.width + ART_PLACARD_GAP + ART_PLACARD_WIDTH;
    const left = -width / 2;
    if (extraFrames.length) {
        const stackHeight = extraFrames.reduce((sum, picture) => sum + picture.height, 0) + extraGap * (extraFrames.length - 1);
        let y = stackHeight / 2;
        for (const picture of extraFrames) {
            picture.group.position.set(left + extrasWidth / 2, y - picture.height / 2, 0);
            group.add(picture.group);
            y -= picture.height + extraGap;
        }
    }
    main.group.position.x = left + extrasSpan + main.width / 2;
    group.add(main.group);

    const placardLeft = left + extrasSpan + main.width + ART_PLACARD_GAP;
    const placardCanvas = drawTextCard(placardEntries, theme, 380);
    const placardScale = ART_PLACARD_WIDTH / placardCanvas.width;
    const placard = wallSlab(placardCanvas, placardScale, 10, theme.card);
    const placardHeight = placardCanvas.height * placardScale;
    placard.position.set(placardLeft + ART_PLACARD_WIDTH / 2, ART_PLACARD_TOP - placardHeight / 2, 0);
    group.add(placard);

    return { group, width, top: Math.max(main.height / 2, ART_PLACARD_TOP), placard };
}

function buildTextPiece(entries, theme) {
    const canvas = drawTextCard(entries, theme, 520, 1.7);
    const scale = ART_FEATURED_WIDTH / canvas.width;
    const group = wallSlab(canvas, scale, 16, theme.card);
    return { group, width: ART_FEATURED_WIDTH, top: canvas.height * scale / 2, placard: null };
}

function artRowLength(groups) {
    let length = 0;
    groups.forEach((pieces, i) => {
        length += pieces.reduce((sum, piece) => sum + piece.width, 0) + ART_PIECE_GAP * Math.max(0, pieces.length - 1);
        if (i > 0) length += ART_SECTION_GAP;
    });
    return length;
}

function canvasPlane(canvas, metresPerPixel) {
    const texture = new THREE.CanvasTexture(canvas);
    texture.anisotropy = 4;
    texture.encoding = THREE.sRGBEncoding;
    const geometry = new THREE.PlaneGeometry(canvas.width * metresPerPixel, canvas.height * metresPerPixel);
    const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true });
    return new THREE.Mesh(geometry, material);
}

function roundedShape(width, height, radius) {
    const x = -width / 2;
    const y = -height / 2;
    const r = Math.min(radius, width / 2, height / 2);
    const shape = new THREE.Shape();
    shape.moveTo(x + r, y);
    shape.lineTo(x + width - r, y);
    shape.quadraticCurveTo(x + width, y, x + width, y + r);
    shape.lineTo(x + width, y + height - r);
    shape.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    shape.lineTo(x + r, y + height);
    shape.quadraticCurveTo(x, y + height, x, y + height - r);
    shape.lineTo(x, y + r);
    shape.quadraticCurveTo(x, y, x + r, y);
    return shape;
}

function wallSlab(canvas, metresPerPixel, radiusPixels, colour) {
    const width = canvas.width * metresPerPixel;
    const height = canvas.height * metresPerPixel;
    const body = new THREE.Mesh(
        new THREE.ExtrudeGeometry(roundedShape(width, height, radiusPixels * metresPerPixel), {
            depth: WALL_ITEM_DEPTH,
            bevelEnabled: false,
            curveSegments: 6
        }),
        [new THREE.MeshBasicMaterial({ visible: false }), new THREE.MeshStandardMaterial({ color: colour, roughness: 0.9 })]
    );
    const face = canvasPlane(canvas, metresPerPixel);
    face.position.z = WALL_ITEM_DEPTH;
    face.material.polygonOffset = true;
    face.material.polygonOffsetFactor = 0;
    face.material.polygonOffsetUnits = -2;
    const group = new THREE.Group();
    group.add(body, face);
    return group;
}

function attachObject(el, object) {
    if (el.hasLoaded) el.setObject3D("mesh", object);
    else el.addEventListener("loaded", () => el.setObject3D("mesh", object), { once: true });
}

function showArtDetails(details) {
    const panel = document.getElementById("art-details");
    if (!panel) return;
    if (!details) {
        panel.classList.remove("shown");
        return;
    }
    panel.replaceChildren();
    const add = (parent, tag, text, className) => {
        const node = document.createElement(tag);
        node.textContent = text;
        if (className) node.className = className;
        parent.appendChild(node);
        return node;
    };
    add(panel, "h3", details.title);
    if (details.subtext) add(panel, "p", details.subtext, "sub");
    let list = null;
    for (const block of details.blocks) {
        if (block.type === "heading") {
            add(panel, "h4", block.text);
            list = null;
            continue;
        }
        list = add(panel, "ul", "");
        for (const item of block.items) add(list, "li", item);
    }
    panel.classList.add("shown");
}

function galleryVisible(object) {
    for (let node = object; node; node = node.parent) if (!node.visible) return false;
    return true;
}

const WALL_LINK_METHODS = {
    initLinks: function () {
        this.links = [];
        this.details = [];
        this.openDetails = null;
        this.hovered = null;
        this.onClick = this.onClick.bind(this);
        document.addEventListener("click", this.onClick);
    },
    removeLinks: function () {
        document.removeEventListener("click", this.onClick);
        setLinkPreview(this, null);
    },
    crosshairTarget: function () {
        const cursor = this.data.cursor;
        const raycaster = cursor && cursor.components.raycaster;
        if (!raycaster) return null;
        const nearest = raycaster.intersections.find((hit) => galleryVisible(hit.object));
        if (!nearest || nearest.distance > this.data.reach) return null;
        return nearest.object;
    },
    ownerOf: function (list, object) {
        for (let target = object; target; target = target.parent) {
            const entry = list.find((item) => (item.object || item.el.object3D) === target);
            if (entry) return entry;
        }
        return null;
    },
    linkUnderCrosshair: function () {
        const target = this.crosshairTarget();
        return target ? this.ownerOf(this.links, target) : null;
    },
    hangPiece: function (rail, piece, x, href) {
        if (href) href = { href, still: true };
        const el = document.createElement("a-entity");
        el.setAttribute("position", { x, y: 0, z: 0 });
        attachObject(el, piece.group);
        rail.appendChild(el);
        if (href) this.links.push({ el, ...href });
        if (piece.details && piece.placard) this.details.push({ object: piece.placard, details: piece.details });
        return el;
    },
    hangRow: function (rail, groups, headingFor) {
        let x = -artRowLength(groups) / 2;
        groups.forEach((pieces, i) => {
            if (i > 0) x += ART_SECTION_GAP;
            const start = x;
            pieces.forEach((piece, j) => {
                if (j > 0) x += ART_PIECE_GAP;
                this.hangPiece(rail, piece, x + piece.width / 2, piece.href);
                x += piece.width;
            });
            const heading = headingFor(i);
            if (heading) this.addHeading(rail, heading, (start + x) / 2, Math.max(0, ...pieces.map((piece) => piece.top)) + 0.15);
        });
    },
    addHeading: function (rail, text, x, bottom) {
        const canvas = drawGalleryText(text, 64, this.theme.text, "bold", this.theme.accent);
        const scale = 0.2 / 64;
        const el = document.createElement("a-entity");
        el.setAttribute("position", { x, y: bottom + canvas.height * scale / 2, z: 0.002 });
        attachObject(el, canvasPlane(canvas, scale));
        rail.appendChild(el);
        return el;
    },
    onClick: function (evt) {
        if (!isAimedClick(evt)) return;
        const link = this.linkUnderCrosshair();
        if (!link) return;
        window.open(link.href, "_blank", "noopener");
    },
    tickLinks: function () {
        const target = this.crosshairTarget();
        const open = target ? this.ownerOf(this.details, target) : null;
        if (open !== this.openDetails) {
            this.openDetails = open;
            showArtDetails(open ? open.details : null);
        }
        const link = target ? this.ownerOf(this.links, target) : null;
        if (link === this.hovered) return;
        if (this.hovered && !this.hovered.still) this.hovered.el.object3D.scale.set(1, 1, 1);
        if (link && !link.still) link.el.object3D.scale.set(1.04, 1.04, 1);
        this.hovered = link;
        setLinkPreview(this, link ? link.href : null);
    }
};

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
        section: { type: "string", default: "" }
    }
});

AFRAME.registerComponent("gallery-sign", {
    schema: {
        text: { type: "string", default: "" },
        color: { type: "color", default: "#2f3440" },
        height: { type: "number", default: 0.3 }
    },
    init: function () {
        if (!this.data.text) return;
        attachObject(this.el, canvasPlane(drawGalleryText(this.data.text, 96, this.data.color, "bold"), this.data.height / 96));
    }
});

const PORTFOLIO_ROOM = {
    southZ: 6.85,
    sideX: 4.5,
    minLength: 13.85,
    wallThickness: 0.1,
    aisleNear: 3.6,
    aisleFar: 2.75,
    cornerMargin: 0.4,
    partitionFace: 0.11,
    railInset: 0.02,
    lightRowSpacing: 7,
    lightX: 2.3
};

AFRAME.registerComponent("portfolio-gallery", {
    ...WALL_LINK_METHODS,
    schema: {
        source: { type: "string", default: "../portfolio/" },
        user: { type: "string", default: "mecaneer23" },
        cursor: { type: "selector", default: "#crosshair" },
        reach: { type: "number", default: 3 },
        walls: { type: "array", default: ["outer", "inner"] }
    },
    init: function () {
        this.theme = galleryTheme();
        this.initLinks();
        this.paintSurfaces();
        this.build();
    },
    remove: function () {
        this.removeLinks();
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
    makePiece: async function (project) {
        const images = await galleryImages(project.image ? [project.image] : []);
        if (!images.length) return null;
        const entries = [
            { kind: "title", text: project.title },
            { kind: "body", text: project.description, space: 6 },
            { kind: "body", text: project.language, dot: project.language ? project.languageColour || "gray" : null, space: 6 }
        ];
        const piece = buildArtPiece(images, entries, this.theme);
        piece.href = project.href;
        return piece;
    },
    build: async function () {
        const source = new URL(this.data.source, window.location.href).href;
        let portfolio;
        try {
            portfolio = await fetchPortfolio(source);
        } catch (error) {
            return;
        }
        const runs = { outer: [[], []], inner: [[], []] };
        await Promise.all(portfolio.sections.map(async (section, index) => {
            section.pieces = (await Promise.all(section.projects.map((project) => this.makePiece(project)))).filter(Boolean);
        }));
        portfolio.sections.forEach((section, index) => {
            if (!section.pieces.length) return;
            const pair = runs[this.data.walls[index]] || runs.inner;
            const half = Math.ceil(section.pieces.length / 2);
            pair[0].push({ heading: section.heading, pieces: section.pieces.slice(0, half) });
            if (section.pieces.length > half) pair[1].push({ heading: section.heading, pieces: section.pieces.slice(half) });
        });
        const runLength = (run) => artRowLength(run.map((group) => group.pieces));
        const r = PORTFOLIO_ROOM;
        const outerNeed = Math.max(runLength(runs.outer[0]), runLength(runs.outer[1])) + 2 * r.cornerMargin;
        const innerNeed = Math.max(runLength(runs.inner[0]), runLength(runs.inner[1]));
        const minPartition = r.minLength - r.aisleNear - r.aisleFar;
        const partition = Math.max(minPartition, innerNeed + 2 * 0.3);
        const length = Math.max(r.minLength, outerNeed, partition + r.aisleNear + r.aisleFar);
        this.layout(length, length - r.aisleNear - r.aisleFar);
        const north = r.southZ - length;
        const centre = (north + r.southZ) / 2;
        const partitionCentre = r.southZ - r.aisleNear - (length - r.aisleNear - r.aisleFar) / 2;
        const rail = (x, z, rotation) => {
            const el = document.createElement("a-entity");
            el.setAttribute("position", { x, y: GALLERY_RAIL_Y, z });
            el.setAttribute("rotation", { x: 0, y: rotation, z: 0 });
            this.el.appendChild(el);
            return el;
        };
        const hang = (el, run) => this.hangRow(el, run.map((group) => group.pieces), (i) => run[i].heading);
        hang(rail(-r.sideX + r.railInset, centre, 90), runs.outer[0]);
        hang(rail(r.sideX - r.railInset, centre, -90), runs.outer[1]);
        hang(rail(-r.partitionFace, partitionCentre, -90), runs.inner[0]);
        hang(rail(r.partitionFace, partitionCentre, 90), runs.inner[1]);
        let recent = null;
        try {
            recent = await fetchMostRecentProject(this.data.user);
        } catch (error) {
            recent = null;
        }
        if (!recent) return;
        const piece = buildTextPiece([
            { kind: "title", text: recent.title },
            { kind: "body", text: recent.description, space: 8 },
            { kind: "body", text: recent.language, dot: recent.language ? recent.languageColour || "gray" : null, space: 8 }
        ], this.theme);
        piece.href = recent.href;
        hang(rail(0, north + r.railInset, 0), [{ heading: "Most Recent Project", pieces: [piece] }]);
    },
    setBox: function (name, position, size) {
        const el = this.el.querySelector(`[data-room-part="${name}"]`);
        if (!el) return;
        el.setAttribute("position", position);
        for (const key of Object.keys(size)) el.setAttribute(key, size[key]);
        const collider = el.components.collider;
        if (collider) collider.stale = true;
    },
    layout: function (length, partition) {
        const r = PORTFOLIO_ROOM, t = r.wallThickness;
        const north = r.southZ - length;
        const centre = (north + r.southZ) / 2;
        const outer = length + 2 * t;
        this.setBox("floor", { x: 0, y: -0.4, z: centre }, { depth: outer });
        this.setBox("ceiling", { x: 0, y: 3.65, z: centre }, { depth: outer });
        this.setBox("left", { x: -r.sideX - t / 2, y: 1.6, z: centre }, { width: outer });
        this.setBox("right", { x: r.sideX + t / 2, y: 1.6, z: centre }, { width: outer });
        this.setBox("far", { x: 0, y: 1.6, z: north - t / 2 }, {});
        this.setBox("partition", { x: 0, y: 1.1, z: r.southZ - r.aisleNear - partition / 2 }, { depth: partition });
        const rows = Math.max(1, Math.ceil(length / r.lightRowSpacing));
        const lights = [...this.el.querySelectorAll(":scope > .ceiling-light")];
        while (lights.length < rows * 2) {
            const copy = lights[0].cloneNode(true);
            this.el.appendChild(copy);
            lights.push(copy);
        }
        lights.forEach((light, i) => {
            const row = Math.floor(i / 2);
            const z = north + (row + 0.5) * (length / rows);
            light.setAttribute("position", { x: i % 2 === 0 ? -r.lightX : r.lightX, y: 3.6, z });
        });
        if (typeof requestShadowUpdate === "function") requestShadowUpdate(2);
    },
    tick: function () {
        this.tickLinks();
    }
});
