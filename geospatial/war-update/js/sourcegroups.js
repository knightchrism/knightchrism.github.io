/* GeoKnight GIS - Daily War Update: "Claimed by" source groups (same vocabulary as scripts/source_groups.py). */
(function (global) {
  'use strict';
  const GROUPS = [
    { id: 'ukraine_official',   label: 'Ukraine (official)',            short: 'UA official',   color: '#3f8cff', sect: 'Russia–Ukraine war' },
    { id: 'ukraine_milblogger', label: 'Ukrainian milbloggers / OSINT', short: 'UA milblogger', color: '#9cc3ff', sect: 'Russia–Ukraine war' },
    { id: 'russia_official',    label: 'Russia (official)',             short: 'RU official',   color: '#e5383b', sect: 'Russia–Ukraine war' },
    { id: 'russia_milblogger',  label: 'Russian milbloggers',           short: 'RU milblogger', color: '#ff9a8f', sect: 'Russia–Ukraine war' },
    { id: 'israel_official',    label: 'Israel (official)',             short: 'Israel',        color: '#4dd0e1', sect: 'Middle East' },
    { id: 'iran_official',      label: 'Iran (official)',               short: 'Iran',          color: '#4caf50', sect: 'Middle East' },
    { id: 'houthi_official',    label: 'Houthis (Ansar Allah)',         short: 'Houthis',       color: '#c5e17a', sect: 'Middle East' },
    { id: 'armed_group',        label: 'Hezbollah / Hamas / other armed groups', short: 'Armed group', color: '#ffb74d', sect: 'Middle East' },
    { id: 'western_official',   label: 'US / NATO / Europe (official)', short: 'US/NATO/EU',    color: '#b39ddb', sect: 'Everyone else' },
    { id: 'other_official',     label: 'Other governments',             short: 'Other govt',    color: '#b0bec5', sect: 'Everyone else' },
    { id: 'independent',        label: 'Independent media & analysts',  short: 'Independent',   color: '#f3e6b3', sect: 'Everyone else' }
  ];
  const BY = {}; GROUPS.forEach((g) => { BY[g.id] = g; });
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function tag(id, long) {
    const g = BY[id]; if (!g) return '';
    return '<span class="sgtag" style="--sg:' + g.color + '" title="Claimed by: ' + esc(g.label) + '">' + esc(long ? g.label : g.short) + '</span>';
  }
  const tags = (ids, long) => (ids || []).map((i) => tag(i, long)).join('');
  global.WarSG = { GROUPS: GROUPS, BY: BY, tag: tag, tags: tags, ids: GROUPS.map((g) => g.id) };
})(window);
