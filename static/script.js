/* =========================================================
   Trip-Sarthi AI
   ========================================================= */
let currentThreadId = localStorage.getItem("travel_thread_id") || null;
let latestAnswerMarkdown = "";
let agentProgressTimer = null;

function setPrompt(text) {
    const input = document.getElementById("userInput");
    input.value = text;
    detectCountryFromText(text);
    input.focus();
}

function resetSession() {
    currentThreadId = null;
    localStorage.removeItem("travel_thread_id");
    const threadInfo = document.getElementById("threadInfo");
    if (threadInfo) threadInfo.textContent = "Thread ID: New Session";
    document.getElementById("userInput").value = "";
    document.getElementById("resultSection").classList.add("hidden");
    hideError();
    resetAgentPipeline();
    applyCountryTheme("global");
}

function setLoading(isLoading) {
    const sendBtn = document.getElementById("sendBtn");
    const btnText = document.getElementById("btnText");
    const btnLoader = document.getElementById("btnLoader");

    sendBtn.disabled = isLoading;

    if (isLoading) {
        btnText.classList.add("hidden");
        btnLoader.classList.remove("hidden");
        startAgentPipelineAnimation();
    } else {
        btnText.classList.remove("hidden");
        btnLoader.classList.add("hidden");
        stopAgentPipelineAnimation();
    }
}

function showError(message) {
    const errorBox = document.getElementById("errorBox");
    errorBox.textContent = message;
    errorBox.classList.remove("hidden");
}

function hideError() {
    const errorBox = document.getElementById("errorBox");
    errorBox.classList.add("hidden");
    errorBox.textContent = "";
}

function normalizeAnswer(answer) {
    let text = "";
    if (typeof answer === "string") {
        text = answer;
    } else if (Array.isArray(answer)) {
        text = answer
            .map((item) => (typeof item === "string" ? item : item?.text || ""))
            .join("\n");
    } else {
        text = String(answer || "");
    }

    // Convert LaTeX symbols/arrows into clean Unicode characters
    return text
        .replace(/\$\s*\\(rightarrow|longrightarrow|to|Rightarrow)\s*\$/g, "→")
        .replace(/\$\s*\\(leftarrow|longleftarrow|Leftarrow)\s*\$/g, "←")
        .replace(/\$\s*\\(leftrightarrow|Leftrightarrow)\s*\$/g, "↔")
        .replace(/\$\s*\\approx\s*\$/g, "≈")
        .replace(/\$\s*\\times\s*\$/g, "×")
        .replace(/\\(rightarrow|longrightarrow|Rightarrow)/g, "→")
        .replace(/\\(leftarrow|longleftarrow|Leftarrow)/g, "←")
        .replace(/\\(leftrightarrow|Leftrightarrow)/g, "↔");
}

function showResult(answer, threadId) {
    const markdownText = normalizeAnswer(answer);
    latestAnswerMarkdown = markdownText;

    const resultSection = document.getElementById("resultSection");
    const resultBox = document.getElementById("resultBox");
    const threadInfo = document.getElementById("threadInfo");

    if (typeof marked !== "undefined") {
        resultBox.innerHTML = marked.parse(markdownText);
    } else {
        resultBox.innerText = markdownText;
    }

    threadInfo.textContent = `Thread ID: ${threadId}`;
    completeAgentPipeline();

    resultSection.classList.remove("hidden");
    resultSection.scrollIntoView({
        behavior: "smooth",
        block: "start"
    });
}

async function sendMessage() {
    hideError();

    const input = document.getElementById("userInput");
    const message = input.value.trim();

    if (!message) {
        showError("Please enter your travel request first.");
        return;
    }

    detectCountryFromText(message);
    setLoading(true);

    try {
        const response = await fetch("/api/travel", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                message: message,
                thread_id: currentThreadId
            })
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(data.error || "Something went wrong.");
        }

        currentThreadId = data.thread_id;
        localStorage.setItem("travel_thread_id", currentThreadId);

        showResult(data.answer, data.thread_id);

    } catch (error) {
        resetAgentPipeline();
        showError(error.message);
    } finally {
        setLoading(false);
    }
}

function copyResult() {
    const resultBox = document.getElementById("resultBox");
    const text = resultBox.innerText;

    if (!text) return;

    navigator.clipboard.writeText(text)
        .then(() => {
            const copyBtn = document.querySelector(".copy-btn");
            const oldText = copyBtn.textContent;
            copyBtn.textContent = "Copied!";
            setTimeout(() => {
                copyBtn.textContent = oldText;
            }, 1400);
        })
        .catch(() => {
            showError("Could not copy result.");
        });
}

function downloadPDF() {
    const pdfContent = document.getElementById("pdfContent");

    if (!latestAnswerMarkdown || !pdfContent) {
        showError("No travel plan available to download.");
        return;
    }

    const downloadBtn = document.querySelector(".download-btn");
    const oldText = downloadBtn.textContent;

    downloadBtn.textContent = "Preparing PDF...";
    downloadBtn.disabled = true;

    const options = {
        margin: 0.5,
        filename: "trip-sarthi-travel-plan.pdf",
        image: {
            type: "jpeg",
            quality: 0.98
        },
        html2canvas: {
            scale: 2,
            useCORS: true,
            backgroundColor: "#ffffff"
        },
        jsPDF: {
            unit: "in",
            format: "a4",
            orientation: "portrait"
        },
        pagebreak: {
            mode: ["avoid-all", "css", "legacy"]
        }
    };

    html2pdf()
        .set(options)
        .from(pdfContent)
        .save()
        .then(() => {
            downloadBtn.textContent = oldText;
            downloadBtn.disabled = false;
        })
        .catch(() => {
            downloadBtn.textContent = oldText;
            downloadBtn.disabled = false;
            showError("Could not download PDF.");
        });
}

document.addEventListener("keydown", function (event) {
    if (event.ctrlKey && event.key === "Enter") {
        sendMessage();
    }
});

/* =========================================================
   Multi-Agent Pipeline Status Visualizer
   ========================================================= */
const AGENT_STEPS = [
    { key: "flight", label: "Checking flights..." },
    { key: "hotel", label: "Finding hotels..." },
    { key: "itinerary", label: "Building itinerary..." },
    { key: "response", label: "Synthesizing plan..." }
];

function resetAgentPipeline() {
    document.querySelectorAll(".agent-node").forEach((node) => {
        node.classList.remove("active", "done");
    });
}

function startAgentPipelineAnimation() {
    resetAgentPipeline();
    let stepIndex = 0;
    const loaderStatus = document.getElementById("loaderStatus");

    const activateStep = (index) => {
        const nodes = document.querySelectorAll(".agent-node");
        nodes.forEach((node, i) => {
            node.classList.remove("active");
            if (i < index) node.classList.add("done");
            if (i === index) node.classList.add("active");
        });
        if (loaderStatus && AGENT_STEPS[index]) {
            loaderStatus.textContent = AGENT_STEPS[index].label;
        }
    };

    activateStep(0);
    clearInterval(agentProgressTimer);
    agentProgressTimer = setInterval(() => {
        stepIndex = Math.min(stepIndex + 1, AGENT_STEPS.length - 1);
        activateStep(stepIndex);
    }, 2400);
}

function stopAgentPipelineAnimation() {
    clearInterval(agentProgressTimer);
    agentProgressTimer = null;
}

function completeAgentPipeline() {
    stopAgentPipelineAnimation();
    document.querySelectorAll(".agent-node").forEach((node) => {
        node.classList.remove("active");
        node.classList.add("done");
    });
}

/* =========================================================
   Dynamic Country Background & Canvas Animation Engine
   ========================================================= */
const COUNTRY_META = {
    global: {
        label: "Global Routes",
        keywords: ["global", "world", "all country", "international"]
    },
    japan: {
        label: "Japan • Sakura Twilight",
        keywords: ["japan", "tokyo", "kyoto", "osaka", "hokkaido", "fuji", "shibuya"]
    },
    india: {
        label: "India • Royal Heritage",
        keywords: ["india", "delhi", "mumbai", "goa", "jaipur", "agra", "kerala", "rajasthan", "ladakh", "varanasi", "patna", "manali"]
    },
    dubai: {
        label: "Dubai • Desert Skyline",
        keywords: ["dubai", "uae", "abu dhabi", "burj", "emirates"]
    },
    thailand: {
        label: "Thailand • Floating Lanterns",
        keywords: ["thailand", "bangkok", "phuket", "krabi", "pattaya", "chiang mai", "bali"]
    },
    france: {
        label: "France • Parisian Night",
        keywords: ["france", "paris", "nice", "lyon", "eiffel", "riviera"]
    },
    italy: {
        label: "Italy • Mediterranean Dusk",
        keywords: ["italy", "rome", "venice", "milan", "florence", "amalfi", "naples"]
    },
    switzerland: {
        label: "Switzerland • Alpine Snow",
        keywords: ["switzerland", "swiss", "zurich", "geneva", "interlaken", "zermatt", "alps"]
    }
};

const COUNTRY_SKYLINES = {
    global: `
        <svg viewBox="0 0 1440 320" preserveAspectRatio="none">
            <path class="skyline-accent" d="M 140 260 Q 480 40 820 220" />
            <path class="skyline-accent" d="M 520 250 Q 920 20 1310 240" />
            <path class="skyline-back" d="M0,320 L0,255 Q360,185 720,230 T1440,210 L1440,320 Z" />
            <path class="skyline-shape" d="M0,320 L0,275 Q220,235 420,262 L440,262 L448,195 L456,262 L520,265 L520,220 L555,220 L555,265 L690,258 Q740,210 790,258 L930,262 L942,170 L954,262 L1060,255 Q1250,220 1440,268 L1440,320 Z" />
        </svg>`,
    japan: `
        <svg viewBox="0 0 1440 320" preserveAspectRatio="none">
            <!-- Mount Fuji -->
            <path class="skyline-back" d="M460,320 L665,115 Q720,96 775,115 L990,320 Z" />
            <!-- Snow Cap -->
            <path fill="rgba(255,255,255,0.14)" d="M665,115 Q720,96 775,115 L815,155 L780,145 L752,162 L720,144 L688,162 L658,145 L625,155 Z" />
            <!-- Torii Gate + Pagoda + Horizon -->
            <path class="skyline-shape" d="M0,320 L0,265 L140,265 L140,210 L124,210 L156,192 L188,210 L172,210 L172,182 L134,182 L156,164 L178,182 L166,182 L166,155 L156,132 L146,155 L146,182 L172,210 L172,265 L350,265 Q520,250 690,265 L1080,265 L1080,175 L1045,175 L1045,162 L1235,162 L1235,175 L1200,175 L1200,265 L1182,265 L1182,195 L1098,195 L1098,265 L1080,265 L1250,265 L1440,260 L1440,320 Z" />
            <rect class="skyline-shape" x="1032" y="142" width="216" height="12" rx="4" />
        </svg>`,
    india: `
        <svg viewBox="0 0 1440 320" preserveAspectRatio="none">
            <!-- Distant Palace Domes -->
            <path class="skyline-back" d="M0,320 L0,260 Q180,225 360,260 L1080,260 Q1260,225 1440,260 L1440,320 Z" />
            <!-- Taj Mahal Silhouette -->
            <path class="skyline-shape" d="
                M0,320 L0,275 L420,275
                L420,150 L432,140 L444,150 L444,275
                L520,275 L520,200 Q545,175 570,200 L570,215
                L630,215 L630,185 Q720,70 810,185 L810,215
                L870,215 L870,200 Q895,175 920,200 L920,275
                L996,275 L996,150 L1008,140 L1020,150 L1020,275
                L1440,275 L1440,320 Z" />
            <!-- Finial Spire -->
            <line x1="720" y1="88" x2="720" y2="128" stroke="var(--accent)" stroke-width="2.5" opacity="0.7" />
        </svg>`,
    dubai: `
        <svg viewBox="0 0 1440 320" preserveAspectRatio="none">
            <!-- Desert Dunes -->
            <path class="skyline-back" d="M0,320 L0,265 Q300,220 620,262 T1440,250 L1440,320 Z" />
            <!-- Burj Khalifa + Burj Al Arab + Modern Towers -->
            <path class="skyline-shape" d="
                M0,320 L0,270 L180,270 L180,210 L225,210 L225,270
                L270,270 L270,175 L310,165 L310,270
                L390,270 Q435,170 400,125 L412,125 L412,270
                L630,270 L630,215 L665,215 L665,168 L692,168 L692,112 L712,112 L718,22 L724,112 L744,112 L744,168 L771,168 L771,215 L806,215 L806,270
                L910,270 L910,185 L958,185 L958,270
                L1010,270 L1010,145 L1045,165 L1045,270
                L1140,270 L1140,205 L1195,205 L1195,270
                L1440,270 L1440,320 Z" />
        </svg>`,
    thailand: `
        <svg viewBox="0 0 1440 320" preserveAspectRatio="none">
            <!-- Andaman Karst Islands -->
            <path class="skyline-back" d="M0,320 L0,265 Q90,175 180,245 Q240,265 310,265 L1150,265 Q1240,165 1335,245 L1440,265 L1440,320 Z" />
            <!-- Wat Arun Temple Spires -->
            <path class="skyline-shape" d="
                M0,320 L0,276 L540,276
                L565,220 L580,175 L595,220 L620,276
                L660,276 L690,195 L720,78 L750,195 L780,276
                L820,276 L845,220 L860,175 L875,220 L900,276
                L1440,276 L1440,320 Z" />
        </svg>`,
    france: `
        <svg viewBox="0 0 1440 320" preserveAspectRatio="none">
            <!-- Parisian Rooftops -->
            <path class="skyline-back" d="M0,320 L0,240 L180,240 L195,220 L290,220 L305,240 L520,240 L540,225 L900,225 L920,240 L1160,240 L1175,218 L1295,218 L1310,240 L1440,240 L1440,320 Z" />
            <!-- Eiffel Tower Silhouette -->
            <path class="skyline-shape" d="
                M0,320 L0,272 L605,272
                Q660,205 695,120 L714,42 L720,18 L726,42 L745,120 Q780,205 835,272
                L1440,272 L1440,320 Z
                M668,272 Q720,222 772,272 Z" fill-rule="evenodd" />
        </svg>`,
    italy: `
        <svg viewBox="0 0 1440 320" preserveAspectRatio="none">
            <path class="skyline-back" d="M0,320 L0,255 Q360,215 720,250 T1440,245 L1440,320 Z" />
            <!-- Colosseum & Basilica Dome -->
            <path class="skyline-shape" d="
                M0,320 L0,272 L340,272 L340,190 L390,190 Q440,120 490,190 L540,190 L540,272
                L670,272 L670,170 L810,170 L820,195 L980,195 L980,272
                L1120,272 L1132,160 L1144,272
                L1440,272 L1440,320 Z" />
        </svg>`,
    switzerland: `
        <svg viewBox="0 0 1440 320" preserveAspectRatio="none">
            <!-- Distant Alpine Range -->
            <path class="skyline-back" d="M0,320 L0,235 L210,130 L390,225 L620,115 L840,220 L1080,125 L1290,210 L1440,165 L1440,320 Z" />
            <!-- Matterhorn & Foreground Peaks -->
            <path class="skyline-shape" d="M0,320 L0,265 L160,185 L310,255 L520,170 L640,235 L765,78 L895,230 L1050,175 L1240,255 L1440,195 L1440,320 Z" />
            <path fill="rgba(255,255,255,0.14)" d="M765,78 L805,135 L780,126 L762,142 L744,125 L722,136 Z" />
        </svg>`
};

let activeTheme = "global";

function detectCountryFromText(text) {
    const lower = (text || "").toLowerCase();
    for (const [themeKey, meta] of Object.entries(COUNTRY_META)) {
        if (themeKey === "global") continue;
        if (meta.keywords.some((kw) => lower.includes(kw))) {
            applyCountryTheme(themeKey);
            return;
        }
    }
    if (lower.includes("global") || lower.includes("all country")) {
        applyCountryTheme("global");
    }
}

function manualSelectTheme(themeKey) {
    applyCountryTheme(themeKey);
}

function applyCountryTheme(themeKey) {
    if (!COUNTRY_META[themeKey]) themeKey = "global";
    const changed = themeKey !== activeTheme;
    activeTheme = themeKey;

    document.body.setAttribute("data-theme", themeKey);

    const selectEl = document.getElementById("sceneSelect");
    if (selectEl && selectEl.value !== themeKey) {
        selectEl.value = themeKey;
    }

    const badge = document.getElementById("activeSceneBadge");
    if (badge) {
        badge.textContent = `Backdrop: ${COUNTRY_META[themeKey].label}`;
    }

    const skylineLayer = document.getElementById("skylineLayer");
    if (skylineLayer && (changed || !skylineLayer.innerHTML.trim())) {
        skylineLayer.classList.add("switching");
        setTimeout(() => {
            skylineLayer.innerHTML = COUNTRY_SKYLINES[themeKey] || COUNTRY_SKYLINES.global;
            skylineLayer.classList.remove("switching");
        }, changed ? 220 : 0);
    }

    if (changed) {
        initCanvasEntities();
    }
}

/* =========================================================
   HTML5 Canvas Ambient Animation (Per Country)
   ========================================================= */
const canvas = document.getElementById("bgCanvas");
const ctx = canvas ? canvas.getContext("2d") : null;
let width = window.innerWidth;
let height = window.innerHeight;
let particles = [];
let flightArcs = [];
let stars = [];

function resizeCanvas() {
    if (!canvas || !ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    initCanvasEntities();
}

function initCanvasEntities() {
    stars = Array.from({ length: 55 }, () => ({
        x: Math.random() * width,
        y: Math.random() * (height * 0.72),
        r: Math.random() * 1.4 + 0.4,
        phase: Math.random() * Math.PI * 2,
        speed: 0.01 + Math.random() * 0.02
    }));

    particles = [];
    flightArcs = [];

    if (activeTheme === "global") {
        for (let i = 0; i < 5; i++) {
            const sx = Math.random() * width * 0.4;
            const ex = width * 0.55 + Math.random() * width * 0.4;
            const sy = height * (0.28 + Math.random() * 0.48);
            const ey = height * (0.22 + Math.random() * 0.48);
            flightArcs.push({
                sx, sy, ex, ey,
                cx: (sx + ex) / 2,
                cy: Math.min(sy, ey) - (70 + Math.random() * 140),
                t: Math.random(),
                speed: 0.0014 + Math.random() * 0.0014
            });
        }
        return;
    }

    const count = activeTheme === "switzerland" ? 65 : activeTheme === "japan" ? 42 : 34;

    for (let i = 0; i < count; i++) {
        particles.push({
            x: Math.random() * width,
            y: Math.random() * height,
            size: Math.random() * 5 + 3,
            vx: (Math.random() - 0.5) * 0.7,
            vy: Math.random() * 0.8 + 0.35,
            angle: Math.random() * Math.PI * 2,
            spin: (Math.random() - 0.5) * 0.03,
            alpha: Math.random() * 0.65 + 0.25,
            sway: Math.random() * Math.PI * 2
        });
    }
}

function drawStars() {
    for (const s of stars) {
        s.phase += s.speed;
        const opacity = 0.2 + ((Math.sin(s.phase) + 1) / 2) * 0.55;
        ctx.fillStyle = `rgba(226, 232, 240, ${opacity.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
    }
}

function drawGlobalFlightRoutes() {
    for (const arc of flightArcs) {
        // Dashed curved flight path
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(arc.sx, arc.sy);
        ctx.quadraticCurveTo(arc.cx, arc.cy, arc.ex, arc.ey);
        ctx.strokeStyle = "rgba(56, 189, 248, 0.2)";
        ctx.setLineDash([5, 7]);
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();

        // Moving plane dot along quadratic Bezier
        arc.t += arc.speed;
        if (arc.t > 1) arc.t = 0;
        const t = arc.t;
        const inv = 1 - t;
        const x = inv * inv * arc.sx + 2 * inv * t * arc.cx + t * t * arc.ex;
        const y = inv * inv * arc.sy + 2 * inv * t * arc.cy + t * t * arc.ey;

        ctx.beginPath();
        ctx.arc(x, y, 3.2, 0, Math.PI * 2);
        ctx.fillStyle = "#38bdf8";
        ctx.shadowColor = "#38bdf8";
        ctx.shadowBlur = 12;
        ctx.fill();
        ctx.shadowBlur = 0;
    }
}

function drawCountryParticles() {
    for (const p of particles) {
        p.sway += 0.02;

        if (activeTheme === "japan") {
            // Drifting Sakura petals
            p.x += 0.55 + Math.sin(p.sway) * 0.55;
            p.y += p.vy * 0.85;
            p.angle += p.spin;
            if (p.y > height + 20) { p.y = -20; p.x = Math.random() * width; }
            if (p.x > width + 20) p.x = -20;

            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.angle);
            ctx.fillStyle = `rgba(249, 168, 212, ${p.alpha})`;
            ctx.beginPath();
            ctx.ellipse(0, 0, p.size * 1.15, p.size * 0.55, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        } else if (activeTheme === "thailand") {
            // Rising Yi Peng floating lanterns
            p.y -= p.vy * 0.55;
            p.x += Math.sin(p.sway) * 0.35;
            if (p.y < -30) { p.y = height + 20; p.x = Math.random() * width; }

            const glow = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, p.size * 3.2);
            glow.addColorStop(0, `rgba(254, 240, 138, ${p.alpha})`);
            glow.addColorStop(0.5, `rgba(251, 146, 60, ${p.alpha * 0.45})`);
            glow.addColorStop(1, "rgba(251, 146, 60, 0)");
            ctx.fillStyle = glow;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size * 3.2, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = `rgba(254, 215, 170, ${p.alpha})`;
            ctx.fillRect(p.x - p.size * 0.45, p.y - p.size * 0.65, p.size * 0.9, p.size * 1.25);
        } else if (activeTheme === "india" || activeTheme === "italy") {
            // Floating golden embers / diyas
            p.y -= p.vy * 0.42;
            p.x += Math.sin(p.sway) * 0.45;
            if (p.y < -20) { p.y = height + 20; p.x = Math.random() * width; }

            const color = activeTheme === "india" ? "251, 191, 36" : "253, 186, 116";
            const glow = ctx.createRadialGradient(p.x, p.y, 0.5, p.x, p.y, p.size * 2.5);
            glow.addColorStop(0, `rgba(${color}, ${p.alpha})`);
            glow.addColorStop(1, `rgba(${color}, 0)`);
            ctx.fillStyle = glow;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size * 2.5, 0, Math.PI * 2);
            ctx.fill();
        } else if (activeTheme === "switzerland") {
            // Soft Alpine snow
            p.y += p.vy * 0.9;
            p.x += Math.sin(p.sway) * 0.5;
            if (p.y > height + 10) { p.y = -10; p.x = Math.random() * width; }

            ctx.fillStyle = `rgba(224, 242, 254, ${p.alpha * 0.85})`;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size * 0.45, 0, Math.PI * 2);
            ctx.fill();
        } else {
            // Dubai & France shimmering city bokeh / stardust
            p.y -= p.vy * 0.25;
            p.x += Math.cos(p.sway) * 0.25;
            if (p.y < -20) { p.y = height + 20; p.x = Math.random() * width; }

            const rgb = activeTheme === "dubai" ? "250, 204, 21" : "216, 180, 254";
            const twinkle = 0.35 + ((Math.sin(p.sway * 2) + 1) / 2) * 0.55;
            ctx.fillStyle = `rgba(${rgb}, ${(p.alpha * twinkle).toFixed(2)})`;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size * 0.55, 0, Math.PI * 2);
            ctx.fill();
        }
    }
}

function animateBackground() {
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    drawStars();

    if (activeTheme === "global") {
        drawGlobalFlightRoutes();
    } else {
        drawCountryParticles();
    }

    requestAnimationFrame(animateBackground);
}

// Live Country Detection while typing
const userInputEl = document.getElementById("userInput");
if (userInputEl) {
    userInputEl.addEventListener("input", (e) => {
        detectCountryFromText(e.target.value);
    });
}

window.addEventListener("resize", resizeCanvas);
resizeCanvas();
applyCountryTheme("global");
animateBackground();
