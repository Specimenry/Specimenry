// =========================================================================
// SPECIMENRY — duplicates.js
// Find likely duplicate specimens (e.g. copies left by the pre-0.9.23
// "edit saves a copy" bug). Pure logic — no DOM, no IndexedDB.
// Loaded as a classic script before app.js (see index.html).
// =========================================================================
var SpecimenryDuplicates = (function() {
    var IGNORED_KEY = 'specimenry_dup_ignored';

    function normName(s) {
        return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    }

    // Cheap fingerprint of the first photo: data URLs are large, so use
    // length + head + tail instead of the whole string.
    function photoKey(f) {
        var img = f && Array.isArray(f.images) && f.images[0];
        if (typeof img !== 'string' || img.length < 64) return '';
        return img.length + ':' + img.slice(0, 120) + ':' + img.slice(-120);
    }

    function groupKey(ids) {
        return ids.slice().sort().join('|');
    }

    function loadIgnored() {
        try {
            var list = JSON.parse(localStorage.getItem(IGNORED_KEY) || '[]');
            return Array.isArray(list) ? list : [];
        } catch (e) {
            return [];
        }
    }

    function ignoreGroup(ids) {
        var list = loadIgnored();
        var key = groupKey(ids);
        if (list.indexOf(key) === -1) list.push(key);
        try { localStorage.setItem(IGNORED_KEY, JSON.stringify(list)); } catch (e) {}
    }

    /**
     * Group specimens that share a name+type or the same first photo.
     * Draft-cart items are skipped (carts hold alternatives on purpose).
     * Returns [[fossil, fossil, ...], ...], newest-updated first within each group.
     */
    function findGroups(list, ignoredKeys) {
        var items = (list || []).filter(function(f) { return f && f.id && !f.isCartItem; });
        var ignored = ignoredKeys || [];

        // Union-find over item indexes
        var parent = items.map(function(_, i) { return i; });
        function find(i) {
            while (parent[i] !== i) {
                parent[i] = parent[parent[i]];
                i = parent[i];
            }
            return i;
        }
        function union(a, b) {
            var ra = find(a), rb = find(b);
            if (ra !== rb) parent[rb] = ra;
        }

        var firstByKey = {};
        items.forEach(function(f, i) {
            var keys = [];
            var name = normName(f.specimen);
            if (name) keys.push('n:' + (f.type || 'fossil') + ':' + name);
            var pk = photoKey(f);
            if (pk) keys.push('p:' + pk);
            keys.forEach(function(k) {
                if (firstByKey[k] === undefined) firstByKey[k] = i;
                else union(firstByKey[k], i);
            });
        });

        var byRoot = {};
        items.forEach(function(f, i) {
            var r = find(i);
            (byRoot[r] = byRoot[r] || []).push(f);
        });

        return Object.keys(byRoot)
            .map(function(r) { return byRoot[r]; })
            .filter(function(g) {
                return g.length > 1 && ignored.indexOf(groupKey(g.map(function(f) { return f.id; }))) === -1;
            })
            .map(function(g) {
                return g.sort(function(a, b) { return (b.updatedAt || 0) - (a.updatedAt || 0); });
            });
    }

    return {
        findGroups: findGroups,
        groupKey: groupKey,
        loadIgnored: loadIgnored,
        ignoreGroup: ignoreGroup
    };
})();
