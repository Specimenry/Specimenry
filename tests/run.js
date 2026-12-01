/* Lightweight browser tests — no build step */
(function() {
    var resultsEl = document.getElementById('results');
    var summaryEl = document.getElementById('summary');
    var passed = 0;
    var failed = 0;

    function assert(name, cond, detail) {
        var ok = !!cond;
        var line = document.createElement('div');
        line.className = ok ? 'pass' : 'fail';
        line.textContent = (ok ? '✓ ' : '✗ ') + name + (detail && !ok ? ' — ' + detail : '');
        resultsEl.appendChild(line);
        if (ok) passed++; else failed++;
    }

    function assertEq(name, actual, expected) {
        var ok = actual === expected;
        assert(name, ok, 'expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual));
    }

    // --- Formula parser ---
    (function() {
        var pyrite = parseChemicalFormula('FeS2');
        assert('parse FeS2 has Fe', pyrite && pyrite.Fe === 1);
        assert('parse FeS2 has S2', pyrite && pyrite.S === 2);

        var hydrate = parseChemicalFormula('CuSO4·5H2O');
        assert('parse hydrate Cu', hydrate && hydrate.Cu === 1);
        assert('parse hydrate O from sulfate+water', hydrate && hydrate.O >= 5);

        var analysis = analyzeMineralCare('HgS', 'Cinnabar');
        assert('cinnabar analysis has hazard alerts', analysis && analysis.alerts && analysis.alerts.length > 0);

        var empty = parseChemicalFormula('');
        assert('empty formula returns null/empty', !empty || Object.keys(empty).length === 0);
    })();

    // --- Provenance restriction matching ---
    (function() {
        var china = analyzeProvenanceRestrictions('China', '', '');
        assert('China matches restriction', china.length >= 1);
        assert('China is danger-level', china[0].level === 'danger');

        var mongolia = analyzeProvenanceRestrictions('', 'Gobi Desert, Mongolia', '');
        assert('Mongolia in location matches', mongolia.length >= 1);

        var park = analyzeProvenanceRestrictions('', 'Near UNESCO World Heritage site', '');
        assert('Protected site cue matches', park.length >= 1);

        var sweden = analyzeProvenanceRestrictions('Sweden', 'Gotland', 'Hemse');
        assert('Sweden has no restriction alert', sweden.length === 0);

        var html = renderProvenanceRestrictionHtml(china);
        assert('restriction HTML is compact non-empty', typeof html === 'string' && html.indexOf('provenance-alert') !== -1);
        assert('restriction HTML has no long USA disclaimer', html.toLowerCase().indexOf('prpa') === -1);
    })();

    // --- JSON import / export helpers ---
    (function() {
        var sample = [
            { id: 'CAT-1', specimen: 'Megalodon', country: 'USA', tags: ['shark'] },
            { id: 'CAT-2', specimen: 'Amethyst', country: 'Brazil', tags: ['quartz'] }
        ];
        var json = serializeFossilsBackup(sample);
        assert('serialize returns string', typeof json === 'string' && json.indexOf('Megalodon') !== -1);

        var roundtrip = parseFossilsBackup(json);
        assert('parse ok', roundtrip.ok === true);
        assertEq('parse count', roundtrip.fossils.length, 2);
        assertEq('parse specimen', roundtrip.fossils[0].specimen, 'Megalodon');

        var wrapped = parseFossilsBackup(JSON.stringify({ fossils: sample }));
        assert('accepts { fossils: [] } wrapper', wrapped.ok && wrapped.fossils.length === 2);

        var withTrips = parseFossilsBackup(JSON.stringify({
            format: 'specimenry-backup',
            version: 2,
            fossils: sample,
            trips: [{ id: 'trip1', title: 'Kem Kem' }]
        }));
        assert('accepts trips in backup', withTrips.ok && withTrips.trips && withTrips.trips.length === 1);

        var full = serializeFullBackup(sample, [{ id: 't1', title: 'Field day' }], [{ id: 'l1', name: 'Kem Kem' }]);
        assert('serializeFullBackup includes trips', typeof full === 'string' && full.indexOf('Field day') !== -1 && full.indexOf('specimenry-backup') !== -1);
        assert('serializeFullBackup includes localities', full.indexOf('Kem Kem') !== -1 && full.indexOf('"localities"') !== -1);

        var withLoc = parseFossilsBackup(JSON.stringify({
            format: 'specimenry-backup',
            fossils: sample,
            trips: [],
            localities: [{ id: 'loc1', name: 'Lyme Regis' }]
        }));
        assert('accepts localities in backup', withLoc.ok && withLoc.localities && withLoc.localities.length === 1);

        var bad = parseFossilsBackup('{ "not": "an array" }');
        assert('rejects non-array', bad.ok === false && !!bad.error);

        var broken = parseFossilsBackup('{ invalid');
        assert('rejects invalid JSON', broken.ok === false);

        if (typeof escapeHtml === 'function') {
            assert('escapeHtml escapes quotes', escapeHtml('"x"') === '&quot;x&quot;');
            assert('escapeHtml escapes angle', escapeHtml('<script>') === '&lt;script&gt;');
        }
    })();

    // --- Shareable catalog privacy ---
    (function() {
        if (typeof SpecimenryShareCatalog === 'undefined') {
            assert('SpecimenryShareCatalog loaded', false);
            return;
        }
        var dirty = {
            id: 'X1',
            specimen: 'T. rex',
            country: 'USA',
            price: 9999,
            purchasePrice: 100,
            salePrice: 200,
            storageRoom: 'Vault',
            storageDrawer: 'D1',
            seller: 'Secret Dealer',
            provenanceDocs: [{ name: 'permit.pdf' }],
            notes: 'Private note',
            images: ['data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='],
            isWishlist: false,
            isSold: false,
            isForSale: false,
            isDream: false,
            isCartItem: false
        };
        var pub = SpecimenryShareCatalog.pickPublicSpecimen(dirty, { includeNotes: false, includePhotos: true });
        assert('public catalog keeps specimen name', pub && pub.specimen === 'T. rex');
        assert('public catalog strips price', pub && pub.price == null);
        assert('public catalog strips storage', pub && pub.storageDrawer == null && pub.storageRoom == null);
        assert('public catalog strips seller', pub && pub.seller == null);
        assert('public catalog strips provenance docs', pub && pub.provenanceDocs == null);
        assert('public catalog omits notes by default', pub && !pub.notes);
        assert('public catalog can include photo', pub && pub.images && pub.images.length === 1);

        var payload = SpecimenryShareCatalog.buildPayload([dirty], { title: 'Test', includePhotos: false });
        assert('payload marks privacy', payload.privacy && payload.privacy.pricesExcluded === true);
        assertEq('payload count', payload.count, 1);
        var html = SpecimenryShareCatalog.renderHtml(payload);
        assert('html is shareable document', html.indexOf('Read-only') !== -1 && html.indexOf('T. rex') !== -1);
        assert('html does not contain price', html.indexOf('9999') === -1);
    })();

    // --- Share card (no prices in canvas pipeline inputs) ---
    (function() {
        if (typeof SpecimenryShareCard === 'undefined') {
            assert('SpecimenryShareCard loaded', false);
            return;
        }
        assert('share card API has share', typeof SpecimenryShareCard.share === 'function');
        assert('share card API has download', typeof SpecimenryShareCard.download === 'function');
        assert('share card API has renderToCanvas', typeof SpecimenryShareCard.renderToCanvas === 'function');
    })();

    // --- ZIP / CSV export helpers ---
    (function() {
        if (typeof SpecimenryExportZip === 'undefined') {
            assert('SpecimenryExportZip loaded', false);
            return;
        }
        var csv = SpecimenryExportZip.buildCsv([{
            id: 'S1',
            specimen: 'T. rex',
            type: 'fossil',
            country: 'USA',
            notes: 'Has, comma',
            images: ['data:image/jpeg;base64,/9j/4AAQ'],
            isCartItem: false
        }, {
            id: 'CART',
            specimen: 'skip',
            isCartItem: true,
            images: []
        }]);
        assert('csv has header', csv.indexOf('Specimen Name') !== -1);
        assert('csv includes specimen', csv.indexOf('T. rex') !== -1);
        assert('csv escapes commas', csv.indexOf('"Has, comma"') !== -1);
        assert('csv skips cart items', csv.indexOf('skip') === -1);
        assert('csv references photo path', csv.indexOf('photos/S1_01.jpg') !== -1);
    })();

    // --- Backup reminders / fingerprint ---
    (function() {
        if (typeof SpecimenryBackup === 'undefined') {
            assert('SpecimenryBackup loaded', false);
            return;
        }
        var fp1 = SpecimenryBackup.fingerprintLists(
            [{ id: 'A' }, { id: 'B' }],
            [{ id: 'T1' }]
        );
        var fp2 = SpecimenryBackup.fingerprintLists(
            [{ id: 'B' }, { id: 'A' }],
            [{ id: 'T1' }]
        );
        var fp3 = SpecimenryBackup.fingerprintLists([{ id: 'A' }], [{ id: 'T1' }]);
        assert('fingerprint stable regardless of order', fp1 === fp2);
        assert('fingerprint changes when ids change', fp1 !== fp3);

        var check = SpecimenryBackup.describeRestoreCheck(
            [{ id: 'A', specimen: 'X' }],
            [],
            'test.json'
        );
        assert('restore check message mentions OK', check.message.indexOf('Backup check: OK') !== -1);
        assert('restore check has fingerprint', !!check.fingerprint);

        assert('remind-after-new default is 10', SpecimenryBackup.REMIND_AFTER_NEW === 10);
        assert('filename looks dated', /specimenry-backup-\d{4}-\d{2}-\d{2}-\d{4}\.json/.test(SpecimenryBackup.buildFilename()));
    })();

    // --- Duplicate finder ---
    (function() {
        if (typeof SpecimenryDuplicates === 'undefined') {
            assert('SpecimenryDuplicates loaded', false);
            return;
        }
        var photo = 'data:image/jpeg;base64,' + new Array(200).join('AbC');
        var list = [
            { id: 'A1', specimen: 'Elrathia kingii', type: 'fossil', updatedAt: 1 },
            { id: 'A2', specimen: 'elrathia  KINGII', type: 'fossil', updatedAt: 5 },
            { id: 'B1', specimen: 'Ammonite', type: 'fossil', images: [photo], updatedAt: 2 },
            { id: 'B2', specimen: 'Ammonite (renamed)', type: 'fossil', images: [photo], updatedAt: 9 },
            { id: 'C1', specimen: 'Quartz', type: 'mineral' },
            { id: 'C2', specimen: 'Quartz', type: 'fossil' },
            { id: 'D1', specimen: 'Megalodon', isCartItem: true },
            { id: 'D2', specimen: 'Megalodon', isCartItem: true }
        ];
        var groups = SpecimenryDuplicates.findGroups(list, []);
        var keys = groups.map(function(g) { return SpecimenryDuplicates.groupKey(g.map(function(f) { return f.id; })); }).sort();
        assertEq('dup finds two groups', groups.length, 2);
        assert('dup matches name case/spacing-insensitive', keys.indexOf('A1|A2') !== -1);
        assert('dup matches same photo despite rename', keys.indexOf('B1|B2') !== -1);
        assert('dup ignores same name across types', keys.join(',').indexOf('C1') === -1);
        assert('dup skips draft-cart items', keys.join(',').indexOf('D1') === -1);
        var ammo = groups.filter(function(g) { return g[0].id.charAt(0) === 'B'; })[0];
        assertEq('dup sorts newest edit first', ammo && ammo[0].id, 'B2');
        var afterIgnore = SpecimenryDuplicates.findGroups(list, ['A1|A2']);
        assertEq('dup respects ignored groups', afterIgnore.length, 1);
    })();

    // --- Time map ---
    (function() {
        if (typeof SpecimenryTimeMap === 'undefined') {
            assert('SpecimenryTimeMap loaded', false);
            return;
        }
        var TM = SpecimenryTimeMap;
        var exact = TM.resolveAge({ ageMa: 68, geologicalPeriod: 'Cretaceous' });
        assert('timemap prefers exact ageMa', exact && exact.age === 68 && exact.approx === false);
        var mid = TM.resolveAge({ ageMa: 0, geologicalPeriod: 'Jurassic' });
        assert('timemap falls back to period midpoint', mid && mid.approx === true && mid.age > 145 && mid.age < 201.4);
        assert('timemap places Proterozoic', !!TM.resolveAge({ geologicalPeriod: 'Proterozoic' }));
        assert('timemap skips specimen with no age/period', TM.resolveAge({ specimen: 'x' }) === null);

        assert('timemap x increases with age', TM.xForAge(1) < TM.xForAge(100) && TM.xForAge(100) < TM.xForAge(400));
        assert('timemap boundary is continuous', Math.abs(TM.xForAge(66) - TM.xForAge(66.0001)) < 1);

        var many = [];
        for (var i = 0; i < 6; i++) many.push({ id: 'K' + i, specimen: 'Ammonite ' + i, geologicalPeriod: 'Cretaceous' });
        many.push({ id: 'W', specimen: 'Wanted', geologicalPeriod: 'Cretaceous', isWishlist: true });
        many.push({ id: 'M', specimen: 'Quartz', type: 'mineral', ageMa: 100 });
        many.push({ id: 'U', specimen: 'Mystery' });
        var lay = TM.layout(many);
        assertEq('timemap shows only owned fossils', lay.pins.length, 6);
        assertEq('timemap counts unplaced', lay.unplaced, 1);
        var lanes = {};
        lay.pins.forEach(function(p) { lanes[p.side + p.level] = true; });
        assertEq('timemap spreads same-age pins over lanes', Object.keys(lanes).length, 6);

        // 120 specimens crammed into one period: it widens and pins don't stack
        var crowd = [];
        for (var c = 0; c < 120; c++) crowd.push({ id: 'C' + c, specimen: 'Hell Creek ' + c, ageMa: 66.5 + (c % 3) * 0.1 });
        var big = TM.layout(crowd);
        var cret = big.scale.segments.filter(function(s) { return s.name === 'Cretaceous'; })[0];
        var xs = big.pins.map(function(p) { return p.x; }).sort(function(a, b) { return a - b; });
        var minGap = Infinity;
        for (var g = 1; g < xs.length; g++) minGap = Math.min(minGap, xs[g] - xs[g - 1]);
        assert('timemap widens a crowded period', cret.width > 1000);
        assert('timemap spreads crowded pins apart', minGap >= 16);
        assert('timemap keeps spread pins inside their period', xs[0] >= cret.x && xs[xs.length - 1] <= cret.x + cret.width);
        assert('timemap keeps crowded pins within 8 lanes', big.levelsAbove <= 4 && big.levelsBelow <= 4);

        assertEq('timemap formats Ma', TM.formatAge(66), '66 Ma');
        assertEq('timemap formats Ga', TM.formatAge(4600), '4.6 Ga');
        var html = TM.render([{ id: 'X', specimen: '<b>T. rex</b>', ageMa: 67 }]);
        assert('timemap render escapes names', html.indexOf('<b>T. rex') === -1 && html.indexOf('&lt;b&gt;') !== -1);
    })();

    summaryEl.textContent = passed + ' passed, ' + failed + ' failed';
    summaryEl.className = failed ? 'fail' : 'pass';
    if (failed) {
        document.title = 'FAIL — Specimenry tests';
    } else {
        document.title = 'PASS — Specimenry tests';
    }
})();
