// =========================================================================
// SPECIMENRY — timemap.js
// "Time Map": a parchment scroll with a red time line running from today
// back into deep time. Owned fossils are pinned at their age (ageMa, or the
// midpoint of their period when no exact age is recorded).
// Layout math is pure (testable); render() returns an HTML string.
// Loaded as a classic script before app.js (see index.html).
// =========================================================================
var SpecimenryTimeMap = (function() {
    // Young → old, so the scroll reads like travelling back in time.
    // Boundaries per ICS chart (Ma). Precambrian is one compressed segment.
    var SEGMENTS = [
        { name: 'Quaternary',    start: 0,      end: 2.58,   era: 'Cenozoic' },
        { name: 'Neogene',       start: 2.58,   end: 23.03,  era: 'Cenozoic' },
        { name: 'Paleogene',     start: 23.03,  end: 66,     era: 'Cenozoic' },
        { name: 'Cretaceous',    start: 66,     end: 145,    era: 'Mesozoic' },
        { name: 'Jurassic',      start: 145,    end: 201.4,  era: 'Mesozoic' },
        { name: 'Triassic',      start: 201.4,  end: 251.9,  era: 'Mesozoic' },
        { name: 'Permian',       start: 251.9,  end: 298.9,  era: 'Paleozoic' },
        { name: 'Carboniferous', start: 298.9,  end: 358.9,  era: 'Paleozoic' },
        { name: 'Devonian',      start: 358.9,  end: 419.2,  era: 'Paleozoic' },
        { name: 'Silurian',      start: 419.2,  end: 443.8,  era: 'Paleozoic' },
        { name: 'Ordovician',    start: 443.8,  end: 485.4,  era: 'Paleozoic' },
        { name: 'Cambrian',      start: 485.4,  end: 538.8,  era: 'Paleozoic' },
        { name: 'Precambrian',   start: 538.8,  end: 4600,   era: 'Precambrian' }
    ];

    // Period names that map onto a segment, with a representative age when
    // the specimen has no ageMa of its own.
    var PERIOD_FALLBACK_AGE = {
        'proterozoic': 635, 'ediacaran': 560, 'precambrian': 600,
        'archean': 3000, 'hadean': 4300,
        'tertiary': 30, 'mississippian': 340, 'pennsylvanian': 310
    };

    var EXTINCTIONS = [
        { age: 66,    label: 'K–Pg extinction' },
        { age: 201.4, label: 'End-Triassic extinction' },
        { age: 251.9, label: 'End-Permian “Great Dying”' },
        { age: 372.2, label: 'Late Devonian extinction' },
        { age: 443.8, label: 'End-Ordovician extinction' }
    ];

    var LEAD = 170;        // px before "today" — room for the skyline
    var TAIL = 150;        // px after the oldest segment
    var PIN_W = 100;       // min horizontal spacing between pins in one lane
    var MAX_LANES = 8;     // 4 above + 4 below the line
    var LEVEL = 122;       // vertical distance between lanes
    var LINE_GAP = 26;     // gap between the red line and the nearest pin above it
    var LINE_GAP_BELOW = 58; // below the line: clear the boundary + extinction labels
    var LANES_TARGET = 6;  // crowded periods widen until pins fit in ~6 lanes
    var PIN_GAP = PIN_W / LANES_TARGET; // min spacing along the line between neighbours
    var SEG_MARGIN = 50;   // keep pins off the period boundaries

    function segWidth(seg, count) {
        var base = seg.name === 'Precambrian' ? 360 : Math.round(200 + (seg.end - seg.start) * 2.6);
        // Widen periods that hold many specimens so their pins don't pile up
        var needed = Math.ceil((count || 0) * PIN_GAP + 2 * SEG_MARGIN);
        return Math.max(base, needed);
    }

    function buildScale(counts) {
        var x = LEAD;
        var segs = SEGMENTS.map(function(s) {
            var w = segWidth(s, counts && counts[s.name]);
            var out = { name: s.name, start: s.start, end: s.end, era: s.era, x: x, width: w };
            x += w;
            return out;
        });
        return { segments: segs, width: x + TAIL };
    }

    // Default scale (no specimens); render() builds one sized to the collection
    var SCALE = buildScale();

    function xForAge(age, scale) {
        var segs = (scale || SCALE).segments;
        if (!(age > 0)) return LEAD;
        for (var i = 0; i < segs.length; i++) {
            var s = segs[i];
            if (age <= s.end || i === segs.length - 1) {
                var t = Math.min(1, Math.max(0, (age - s.start) / (s.end - s.start)));
                return s.x + t * s.width;
            }
        }
        return LEAD;
    }

    /** { age, approx } or null when the specimen can't be placed. */
    function resolveAge(f) {
        var exact = parseFloat(f && f.ageMa);
        if (exact > 0) return { age: exact, approx: false };
        var p = String((f && f.geologicalPeriod) || '').trim().toLowerCase();
        if (!p) return null;
        for (var i = 0; i < SEGMENTS.length; i++) {
            if (SEGMENTS[i].name.toLowerCase() === p) {
                return { age: (SEGMENTS[i].start + SEGMENTS[i].end) / 2, approx: true };
            }
        }
        if (PERIOD_FALLBACK_AGE[p]) return { age: PERIOD_FALLBACK_AGE[p], approx: true };
        return null;
    }

    function segmentForAge(age) {
        for (var i = 0; i < SEGMENTS.length; i++) {
            if (age <= SEGMENTS[i].end) return SEGMENTS[i].name;
        }
        return 'Precambrian';
    }

    function isOwnedFossil(f) {
        return f && !f.isCartItem && !f.isWishlist && !f.isDream && !f.isSold && !f.isTraded &&
            (f.type || 'fossil') !== 'mineral';
    }

    /**
     * Within one period, keep age order but nudge neighbours apart to at least
     * PIN_GAP, staying inside the period (its width was sized to fit them).
     */
    function spreadInSegment(pins, seg) {
        if (!pins.length) return;
        var lo = seg.x + SEG_MARGIN;
        var hi = seg.x + seg.width - SEG_MARGIN;
        pins.sort(function(a, b) {
            return a.x - b.x || String(a.fossil.specimen || '').localeCompare(String(b.fossil.specimen || ''));
        });
        var i;
        for (i = 0; i < pins.length; i++) {
            pins[i].x = Math.max(pins[i].x, lo, i ? pins[i - 1].x + PIN_GAP : lo);
        }
        for (i = pins.length - 1; i >= 0; i--) {
            pins[i].x = Math.min(pins[i].x, i < pins.length - 1 ? pins[i + 1].x - PIN_GAP : hi);
        }
    }

    /**
     * Place pins: size the scale to the collection, spread crowded periods,
     * then greedily fill lanes nearest the line first, alternating above
     * (even lanes) and below (odd lanes).
     */
    function layout(list) {
        var placed = [];
        var unplaced = 0;
        var counts = {};
        (list || []).forEach(function(f) {
            if (!isOwnedFossil(f)) return;
            var a = resolveAge(f);
            if (!a) { unplaced++; return; }
            var seg = segmentForAge(a.age);
            counts[seg] = (counts[seg] || 0) + 1;
            placed.push({ fossil: f, age: a.age, approx: a.approx, segment: seg });
        });

        var scale = buildScale(counts);
        placed.forEach(function(p) { p.x = xForAge(p.age, scale); });
        scale.segments.forEach(function(seg) {
            spreadInSegment(placed.filter(function(p) { return p.segment === seg.name; }), seg);
        });
        placed.sort(function(a, b) { return a.x - b.x; });

        var laneEnd = [];
        placed.forEach(function(p) {
            var lane = -1;
            for (var k = 0; k < MAX_LANES; k++) {
                if (laneEnd[k] === undefined || p.x - laneEnd[k] >= PIN_W) { lane = k; break; }
            }
            if (lane === -1) {
                // Crowded: reuse the lane that frees up first (pins may overlap slightly)
                lane = 0;
                for (var j = 1; j < MAX_LANES; j++) if (laneEnd[j] < laneEnd[lane]) lane = j;
            }
            laneEnd[lane] = p.x;
            p.side = lane % 2 === 0 ? 'above' : 'below';
            p.level = Math.floor(lane / 2);
        });

        var above = 1, below = 0;
        placed.forEach(function(p) {
            if (p.side === 'above') above = Math.max(above, p.level + 1);
            else below = Math.max(below, p.level + 1);
        });
        return { pins: placed, unplaced: unplaced, levelsAbove: above, levelsBelow: below, scale: scale, counts: counts };
    }

    // --- Rendering ---------------------------------------------------------

    function esc(s) {
        return (typeof escapeHtml === 'function') ? escapeHtml(s) : String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function formatAge(age) {
        if (age >= 1000) return (age / 1000).toFixed(age >= 10000 ? 0 : 1).replace(/\.0$/, '') + ' Ga';
        if (age >= 10) return Math.round(age) + ' Ma';
        if (age >= 1) return age.toFixed(1).replace(/\.0$/, '') + ' Ma';
        if (age >= 0.01) return Math.round(age * 1000) + ' ka';
        return '<10 ka';
    }

    function placeholderIcon(f) {
        var c = String(f.category || '').toLowerCase();
        if (c.indexOf('plant') !== -1) return '🌿';
        if (c.indexOf('trace') !== -1) return '👣';
        if (c.indexOf('micro') !== -1) return '🔬';
        if (c.indexOf('vertebrate') === 0) return '🦴';
        return '🐚';
    }

    // Printed city skyline marking "today" (cf. the skyline in the TV time map)
    var SKYLINE_SVG =
        '<svg class="tm-skyline" viewBox="0 0 120 70" aria-hidden="true">' +
        '<path d="M2 68V44h10v-8h8v32M20 68V30h12v38M32 68V40l6-6 6 6v28M44 68V18h4V10h4v8h4v50M56 68V36h14v32M70 68V24h8l4-6 4 6h2v44M88 68V42h10v26M98 68V32h12v36M110 68V48h8v20" ' +
        'fill="rgba(58,44,43,0.22)" stroke="#3a2c2b" stroke-width="1.3" stroke-linejoin="round"/>' +
        '<path d="M0 68h120" stroke="#3a2c2b" stroke-width="1.5"/>' +
        '<g fill="#f3e6b8" opacity="0.9"><rect x="23" y="34" width="2" height="3"/><rect x="27" y="40" width="2" height="3"/>' +
        '<rect x="48" y="24" width="2" height="3"/><rect x="48" y="32" width="2" height="3"/><rect x="60" y="42" width="2" height="3"/>' +
        '<rect x="74" y="30" width="2" height="3"/><rect x="79" y="38" width="2" height="3"/><rect x="102" y="38" width="2" height="3"/></g>' +
        '</svg>';

    // The line meanders gently, like the hand-drawn route on the TV scroll
    var WAVE_AMP = 7;
    var WAVE_LEN = 560;
    function waveY(x) {
        return WAVE_AMP * Math.sin((2 * Math.PI * x) / WAVE_LEN);
    }
    function wavePath(x0, x1, dy) {
        var d = '';
        for (var x = x0; x <= x1; x += 16) {
            d += (d ? 'L' : 'M') + x + ' ' + (20 + dy + waveY(x)).toFixed(1);
        }
        return d;
    }

    // White "egg" vignettes with a globe, one per era (cf. the ovals on the TV scroll).
    // Continents drift from one blob (Pangaea) towards today's layout.
    var ERA_GLOBES = {
        Paleogene: { era: 'Cenozoic',    land: 'M14 12c4-3 9-2 10 2s-3 6-6 6-6-4-4-8zM27 9c3-1 6 1 6 4s-3 3-5 2-3-5-1-6zM20 24c3 0 5 2 4 5s-4 2-5 0 0-5 1-5z' },
        Triassic:  { era: 'Mesozoic',    land: 'M11 13c5-6 16-6 21-1s1 13-6 15-13-2-15-6-2-5 0-8z' },
        Cambrian:  { era: 'Paleozoic',   land: 'M12 20c2-4 7-5 9-2s-1 7-4 7-6-2-5-5zM24 10c3-2 7 0 7 3s-4 4-6 3-3-4-1-6z' },
        Precambrian: { era: 'Precambrian', land: 'M17 14c3-2 8-1 9 2s-2 6-5 6-6-5-4-8z' }
    };
    function globeOval(info) {
        return '<span class="tm-globe" title="' + esc(info.era) + '">' +
            '<svg viewBox="0 0 44 36" aria-hidden="true">' +
            '<circle cx="22" cy="18" r="14" fill="#dfe3e2" stroke="#6f6262" stroke-width="0.8"/>' +
            '<path d="' + info.land + '" fill="#b09a5e" stroke="#7d6a3a" stroke-width="0.5"/>' +
            '<g fill="none" stroke="#6f6262" stroke-width="0.4" opacity="0.7">' +
            '<ellipse cx="22" cy="18" rx="7" ry="14"/><ellipse cx="22" cy="18" rx="14" ry="5"/><path d="M8 18h28M22 4v28"/></g>' +
            '</svg></span>';
    }

    // --- Thumbnails ----------------------------------------------------------
    // Specimen photos are full-size data URLs (often 0.5 MB+, 1600px+). Putting
    // ~200 of them in a scrolling map made the browser decode them while
    // scrolling. Instead each pin gets a small pre-faded thumbnail, made once,
    // lazily, and kept in memory for the session.
    var THUMB_W = 168;             // 2x the 84x60 oval, for sharp retina
    var THUMB_H = 120;
    var THUMBS = {};               // key -> small data URL
    var lastSources = {};          // key -> full-size source, for pins in the last render
    var thumbQueue = [];
    var thumbBusy = false;

    function thumbKey(id, src) {
        return id + ':' + src.length + ':' + src.slice(-24);
    }

    function decodeImage(src) {
        // Off-main-thread decode where supported; fall back to <img>
        if (typeof createImageBitmap === 'function' && typeof fetch === 'function') {
            return fetch(src).then(function(r) { return r.blob(); }).then(function(b) {
                return createImageBitmap(b);
            }).catch(function() { return decodeWithImg(src); });
        }
        return decodeWithImg(src);
    }
    function decodeWithImg(src) {
        return new Promise(function(resolve, reject) {
            var im = new Image();
            im.onload = function() { resolve(im); };
            im.onerror = reject;
            im.src = src;
        });
    }

    function makeThumb(src) {
        return decodeImage(src).then(function(bmp) {
            var c = document.createElement('canvas');
            c.width = THUMB_W;
            c.height = THUMB_H;
            var g = c.getContext('2d');
            var sw = bmp.width, sh = bmp.height;
            var s = Math.max(THUMB_W / sw, THUMB_H / sh);       // cover-crop
            var dw = sw * s, dh = sh * s;
            if ('filter' in g) g.filter = 'sepia(0.3) saturate(0.85)';
            g.drawImage(bmp, (THUMB_W - dw) / 2, (THUMB_H - dh) / 2, dw, dh);
            if ('filter' in g) g.filter = 'none';
            if (bmp.close) bmp.close();
            // Bake in the soft oval fade (was a costly CSS mask on every photo)
            g.globalCompositeOperation = 'destination-in';
            g.translate(THUMB_W / 2, THUMB_H / 2);
            g.scale(THUMB_W / 2, THUMB_H / 2);
            var grad = g.createRadialGradient(0, 0, 0, 0, 0, 1);
            grad.addColorStop(0.68, 'rgba(0,0,0,1)');
            grad.addColorStop(1, 'rgba(0,0,0,0)');
            g.fillStyle = grad;
            g.fillRect(-1, -1, 2, 2);
            var url = c.toDataURL('image/webp', 0.82);
            if (url.indexOf('data:image/webp') !== 0) url = c.toDataURL('image/png');
            return url;
        });
    }

    function pumpThumbs() {
        if (thumbBusy || !thumbQueue.length) return;
        thumbBusy = true;
        var job = thumbQueue.shift();
        var done = function() {
            thumbBusy = false;
            // Yield between thumbnails so scrolling stays smooth
            setTimeout(pumpThumbs, 16);
        };
        if (THUMBS[job.key]) { job.apply(THUMBS[job.key]); done(); return; }
        makeThumb(job.src).then(function(url) {
            THUMBS[job.key] = url;
            job.apply(url);
        }).catch(function() { /* keep the placeholder icon */ }).then(done);
    }

    // Full-digit ages like the numerals printed along the TV scroll's edge
    function fullYears(ma) {
        var n = Math.round(ma * 1e6);
        return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    }

    function render(list) {
        var data = layout(list);
        // Header strip + pins above the line; below needs room for boundary/extinction labels
        var topSpace = 80 + LINE_GAP + data.levelsAbove * LEVEL;
        var bottomSpace = (data.levelsBelow ? LINE_GAP_BELOW + data.levelsBelow * LEVEL + 8 : 64) + 30;
        var H = topSpace + bottomSpace;
        var cy = topSpace;

        var counts = data.counts;
        var scale = data.scale;
        lastSources = {};

        var html = '<div class="tm-wrap">';
        html += '<div class="tm-header">' +
            '<div><h2>Time Map</h2>' +
            '<p>Travel back through time — your collection pinned where it lived. Drag or scroll the map →</p></div>' +
            '<div class="tm-stats">' + data.pins.length + ' placed' +
            (data.unplaced ? ' · <span title="Add a period or age (Ma) to place these">' + data.unplaced + ' without period/age</span>' : '') +
            '</div></div>';

        html += '<div class="tm-chips" role="toolbar" aria-label="Jump to period">';
        scale.segments.forEach(function(s) {
            var n = counts[s.name] || 0;
            html += '<button type="button" class="tm-chip' + (n ? '' : ' tm-chip--empty') + '" data-tm-jump="' + Math.round(s.x) + '">' +
                esc(s.name) + (n ? ' <span>' + n + '</span>' : '') + '</button>';
        });
        html += '</div>';

        html += '<div class="tm-scroll">';
        html += '<div class="tm-roller tm-roller--left" aria-hidden="true"></div>';
        html += '<div class="tm-viewport" tabindex="0" aria-label="Time map, scroll horizontally">';
        html += '<div class="tm-parchment" style="width:' + scale.width + 'px;height:' + H + 'px;">';

        // Rose-brown edge bands (the printed border of the TV scroll)
        html += '<div class="tm-edge tm-edge--top"></div><div class="tm-edge tm-edge--bottom"></div>';

        // Period columns with faded headers; era globes at the start of each era
        scale.segments.forEach(function(s, i) {
            var globe = ERA_GLOBES[s.name] ? globeOval(ERA_GLOBES[s.name]) : '';
            html += '<div class="tm-period tm-era-' + s.era.toLowerCase() + (i % 2 ? ' tm-period--alt' : '') + '" ' +
                'style="left:' + s.x + 'px;width:' + s.width + 'px;">' +
                '<div class="tm-period-head"><div>' +
                '<div class="tm-period-name">' + esc(s.name) + '</div>' +
                '<div class="tm-period-range">' + formatAge(s.end) + ' – ' + (s.start ? formatAge(s.start) : 'today') + '</div>' +
                '</div>' + globe + '</div>' +
                '</div>';
        });

        // Boundary ages as full numerals in the bottom border
        scale.segments.forEach(function(s) {
            if (!s.start) return;
            html += '<div class="tm-boundary" style="left:' + s.x + 'px;">' + fullYears(s.start) + '</div>';
        });
        html += '<div class="tm-boundary tm-boundary--end" style="left:' + (scale.width - TAIL) + 'px;">' + fullYears(4600) + '</div>';

        // The meandering dark-red time line, with a dotted companion line
        var lineX0 = LEAD - 20;
        var lineX1 = scale.width - TAIL;
        html += '<svg class="tm-line" style="top:' + (cy - 20) + 'px;" width="' + scale.width + '" height="40" aria-hidden="true">' +
            '<path class="tm-line-dots" d="' + wavePath(lineX0, lineX1, 11) + '"/>' +
            '<path class="tm-line-shadow" d="' + wavePath(lineX0, lineX1, 1.2) + '"/>' +
            '<path class="tm-line-red" d="' + wavePath(lineX0, lineX1, 0) + '"/>' +
            '</svg>';

        EXTINCTIONS.forEach(function(e) {
            var ex = xForAge(e.age, scale);
            html += '<div class="tm-extinction" style="left:' + ex + 'px;top:' + (cy + waveY(ex)).toFixed(1) + 'px;" title="' + esc(e.label) + ' · ' + formatAge(e.age) + '">' +
                '<span class="tm-extinction-mark">✕</span><span class="tm-extinction-label">' + esc(e.label) + '</span></div>';
        });

        html += '<div class="tm-today" style="left:' + (LEAD - 150) + 'px;top:' + (cy - 82) + 'px;">' + SKYLINE_SVG + '<span>Today</span></div>';
        html += '<div class="tm-origin" style="left:' + (scale.width - TAIL + 14) + 'px;top:' + (cy - 38) + 'px;">' +
            globeOval({ era: 'Earth forms', land: '' }) + '<span>Earth forms<br>4.6 Ga</span></div>';

        // Specimen pins
        data.pins.forEach(function(p) {
            var f = p.fossil;
            var w = waveY(p.x);
            var offset = (p.side === 'above' ? LINE_GAP : LINE_GAP_BELOW) + p.level * LEVEL;
            var img = (Array.isArray(f.images) && typeof f.images[0] === 'string') ? f.images[0] : '';
            var ageText = (p.approx ? '~' + esc(p.segment === 'Precambrian' ? 'Precambrian' : p.segment) : formatAge(p.age));
            // Never put the full-size photo in the map: show a cached small
            // thumbnail, or queue one to be made when the pin scrolls near view.
            var face;
            if (img) {
                var key = thumbKey(f.id, img);
                if (THUMBS[key]) {
                    face = '<img src="' + THUMBS[key] + '" alt="">';
                } else {
                    lastSources[key] = img;
                    face = '<span class="tm-pin-icon tm-pin-icon--loading" data-tm-thumb="' + esc(key) + '">' + placeholderIcon(f) + '</span>';
                }
            } else {
                face = '<span class="tm-pin-icon">' + placeholderIcon(f) + '</span>';
            }
            var label = '<span class="tm-pin-label"><em>' + esc(f.specimen || 'Unnamed') + '</em><small>' + ageText + '</small></span>';
            var posStyle = 'left:' + p.x.toFixed(1) + 'px;' +
                (p.side === 'above' ? 'bottom:' + (H - cy + offset) + 'px;' : 'top:' + (cy + offset) + 'px;');
            // Stem runs from the pin to the line at its (wavy) height here
            var stemStyle = p.side === 'above'
                ? 'top:' + (cy - offset) + 'px;height:' + (offset + w).toFixed(1) + 'px;'
                : 'top:' + (cy + w).toFixed(1) + 'px;height:' + (offset - w).toFixed(1) + 'px;';

            html += '<span class="tm-stem tm-stem--' + p.side + '" style="left:' + p.x.toFixed(1) + 'px;' + stemStyle + '"></span>';
            html += '<button type="button" class="tm-pin tm-pin--' + p.side + (p.approx ? ' tm-pin--approx' : '') + '" ' +
                'style="' + posStyle + '" data-tm-id="' + esc(f.id) + '" ' +
                'title="' + esc((f.specimen || 'Unnamed') + ' · ' + (p.approx ? '~' : '') + formatAge(p.age) + (f.location ? ' · ' + f.location : '')) + '">' +
                (p.side === 'above' ? label + '<span class="tm-pin-face">' + face + '</span>'
                                    : '<span class="tm-pin-face">' + face + '</span>' + label) +
                '</button>';
        });

        html += '</div></div>';
        html += '<div class="tm-roller tm-roller--right" aria-hidden="true"></div>';
        html += '</div>';

        if (!data.pins.length) {
            html += '<p class="tm-empty">No fossils placed yet. Give a specimen a <strong>period</strong> or an <strong>age (Ma)</strong> and it appears on the map.</p>';
        } else {
            html += '<p class="tm-legend"><span class="tm-legend-solid"></span> exact age &nbsp; <span class="tm-legend-dashed"></span> period only (placed at its midpoint) &nbsp; <span class="tm-legend-x">✕</span> mass extinction</p>';
        }
        html += '</div>';
        return html;
    }

    /** Wire jump chips, drag-to-scroll and pin clicks inside a rendered container. */
    function bind(container, onOpen) {
        var viewport = container.querySelector('.tm-viewport');
        if (!viewport) return;

        Array.prototype.forEach.call(container.querySelectorAll('[data-tm-jump]'), function(btn) {
            btn.addEventListener('click', function() {
                // Leave room for pins sitting right at the period's young edge
                var x = parseInt(btn.getAttribute('data-tm-jump'), 10) - 110;
                viewport.scrollTo({ left: Math.max(0, x), behavior: 'smooth' });
            });
        });

        // Make thumbnails for pins as they come within ~a screen of view
        var pending = container.querySelectorAll('[data-tm-thumb]');
        thumbQueue = [];
        var swap = function(el) {
            return function(url) {
                if (!el.isConnected) return;
                var im = document.createElement('img');
                im.alt = '';
                im.src = url;
                el.replaceWith(im);
            };
        };
        var enqueue = function(el) {
            var key = el.getAttribute('data-tm-thumb');
            var src = lastSources[key];
            if (src) thumbQueue.push({ key: key, src: src, apply: swap(el) });
        };
        if (typeof IntersectionObserver === 'function') {
            var io = new IntersectionObserver(function(entries) {
                entries.forEach(function(entry) {
                    if (!entry.isIntersecting) return;
                    io.unobserve(entry.target);
                    enqueue(entry.target);
                });
                pumpThumbs();
            }, { root: viewport, rootMargin: '0px 900px' });
            Array.prototype.forEach.call(pending, function(el) { io.observe(el); });
        } else {
            Array.prototype.forEach.call(pending, enqueue);
            pumpThumbs();
        }

        // Mouse drag rolls the scroll; touch uses native scrolling.
        viewport.addEventListener('pointerdown', function(e) {
            if (e.pointerType !== 'mouse' || e.button !== 0) return;
            drag = { viewport: viewport, moved: false, startX: e.clientX, startLeft: viewport.scrollLeft };
        });
        bindWindowDragOnce();

        viewport.addEventListener('click', function(e) {
            if (justDragged) { justDragged = false; e.preventDefault(); return; }
            var pin = e.target.closest('[data-tm-id]');
            if (pin && typeof onOpen === 'function') onOpen(pin.getAttribute('data-tm-id'));
        });
    }

    // One set of window listeners shared by every render (no leak on re-render)
    var drag = null;
    var justDragged = false;
    var windowBound = false;
    function bindWindowDragOnce() {
        if (windowBound) return;
        windowBound = true;
        var dragFrame = 0;
        var dragX = 0;
        window.addEventListener('pointermove', function(e) {
            if (!drag) return;
            var dx = e.clientX - drag.startX;
            if (!drag.moved && Math.abs(dx) > 4) {
                drag.moved = true;
                drag.viewport.classList.add('tm-dragging');
            }
            if (!drag.moved) return;
            // At most one scroll update per frame (pointermove can fire faster)
            dragX = dx;
            if (!dragFrame) {
                dragFrame = requestAnimationFrame(function() {
                    dragFrame = 0;
                    if (drag) drag.viewport.scrollLeft = drag.startLeft - dragX;
                });
            }
        });
        window.addEventListener('pointerup', function() {
            if (!drag) return;
            justDragged = drag.moved;
            drag.viewport.classList.remove('tm-dragging');
            drag = null;
            // The click (if any) fires right after pointerup; don't let a drag
            // released outside the map swallow a later click.
            setTimeout(function() { justDragged = false; }, 0);
        });
    }

    return {
        SEGMENTS: SEGMENTS,
        resolveAge: resolveAge,
        xForAge: xForAge,
        layout: layout,
        render: render,
        bind: bind,
        makeThumb: makeThumb,
        formatAge: formatAge
    };
})();
