/* global sauce */

/*
 * A progress bar that assembles a road bike part by part and rides away with it when done.
 * The drawing is animated by _bicycle.scss, which only needs the --bike-progress set here.
 */

const finaleTime = 2200;
const rear = [92, 150];
const front = [288, 150];
const crank = [172, 163];


function circle([x, y], r) {
    return `M${x} ${y - r}a${r} ${r} 0 1 1 0 ${2 * r}a${r} ${r} 0 1 1 0 ${-2 * r}`;
}


function wheel([x, y]) {
    const spokes = Array.from({length: 14}, (_, i) => {
        const angle = i / 14 * 2 * Math.PI;
        const point = (r, a) => `${(x + r * Math.sin(a)).toFixed(1)} ${(y - r * Math.cos(a)).toFixed(1)}`;
        // Leave the hub at a slant like real spokes
        return ['spoke', `M${point(5, angle + (i % 2 ? 1.2 : -1.2))}L${point(58, angle)}`];
    });
    return [
        ['hub', circle([x, y], 4)],
        ...spokes,
        ['rim', circle([x, y], 59)],
        ['tire', circle([x, y], 65)],
    ];
}


// Each part is [CSS class, path].  Listed in order of assembly.
const groups = {
    frame: [
        ['tube', 'M142 64L172 163'],
        ['tube', 'M172 163L261 77'],
        ['tube', 'M255 57L143 67'],
        ['tube stay', 'M172 163L92 150'],
        ['tube stay', 'M92 150L143 67'],
        ['tube head', 'M254 51L262 81'],
        ['fork', 'M262 81L277 128Q281 142 288 150'],
    ],
    cockpit: [
        ['metal', 'M142 64L133 36'],
        ['saddle', 'M108 32Q121 28 134 33L160 35'],
        ['metal', 'M254 51L252 43L272 40'],
        ['grip', 'M272 40L288 41C304 43 303 66 287 67L277 67'],
        ['lever', 'M291 41L298 34M296 39Q301 50 295 60'],
    ],
    rearWheel: wheel(rear),
    frontWheel: wheel(front),
    chain: [
        ['metal', circle(rear, 9)],
        ['metal', 'M95 157L101 174'],
        ['chain', 'M172 144L92 141A9 9 0 0 0 87 157L101 176L172 182'],
    ],
    crank: [
        ['ring', circle(crank, 18)],
        ['metal', 'M172 163L205 172'],
        ['metal', 'M172 163L139 154'],
        ['pedal', 'M197 172L214 172'],
        ['pedal', 'M130 154L147 154'],
    ],
    bottle: [
        ['bottle', 'M193 134L215 113'],
        ['bottle-cap', 'M219 109L222 106'],
    ],
};
const stack = ['rearWheel', 'frontWheel', 'chain', 'frame', 'cockpit', 'bottle', 'crank'];  // Back to front


function renderSVG() {
    const html = {};
    let index = 0;
    for (const [group, parts] of Object.entries(groups)) {
        html[group] = `<g class="${group}">` + parts.map(([cls, d]) =>
            `<path class="part ${cls}" pathLength="1" style="--part: ${index++}" d="${d}"/>`
        ).join('') + '</g>';
    }
    const bike = stack.map(x => html[x]).join('');
    return `
        <svg viewBox="0 0 380 220" style="--parts: ${index}" aria-hidden="true">
            <g class="blueprint">${bike}</g>
            <g class="wind"><path d="M20 60H-60M10 100H-110M25 140H-40"/></g>
            <g class="rider">${bike}</g>
        </svg>
        <div class="road"></div>`;
}


export class Bicycle {
    constructor() {
        this.el = document.createElement('div');
        this.el.className = 'sauce-bicycle waiting';
        this.el.setAttribute('role', 'progressbar');
        this.el.innerHTML = renderSVG();
    }

    setProgress(done, total) {
        this.el.classList.remove('waiting');
        this.el.setAttribute('aria-valuemax', total);
        this.el.setAttribute('aria-valuenow', done);
        this.el.style.setProperty('--bike-progress', total ? done / total : 1);
    }

    /* Resolves when the finished bike is out of sight.  Not worth waiting for if nobody can see it. */
    async rideAway() {
        if (document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) {
            return;
        }
        this.el.style.setProperty('--bike-finale', `${finaleTime}ms`);
        this.el.classList.add('finished');
        await sauce.sleep(finaleTime);
    }
}
