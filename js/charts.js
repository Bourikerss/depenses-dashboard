/* Graphiques Chart.js. Couleurs lues dans les variables CSS (clair/sombre). */
window.Graphes = (() => {
  const instances = {};
  const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const euros = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
  const eurosRond = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
  const nomMois = ym => {
    const [a, m] = ym.split('-').map(Number);
    return new Date(a, m - 1, 1).toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' });
  };

  function base() {
    Chart.defaults.font.family = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    Chart.defaults.color = css('--encre-2');
    Chart.defaults.borderColor = css('--grille');
    return {
      responsive: true, maintainAspectRatio: false, animation: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: css('--surface'), titleColor: css('--encre'), bodyColor: css('--encre-2'),
          borderColor: css('--axe'), borderWidth: 1, padding: 10, displayColors: false,
          callbacks: { label: c => euros.format(c.parsed.y ?? c.parsed) },
        },
      },
    };
  }

  function axes() {
    return {
      x: { grid: { display: false }, border: { color: css('--axe') } },
      y: { border: { display: false }, grid: { color: css('--grille') }, ticks: { callback: v => eurosRond.format(v), maxTicksLimit: 6 } },
    };
  }

  function dessiner(id, config) {
    if (instances[id]) instances[id].destroy();
    instances[id] = new Chart(document.getElementById(id), config);
  }

  function barres(id, donnees, couleur) {
    const o = base();
    o.scales = axes();
    o.plugins.tooltip.callbacks.title = items => nomMois(donnees[items[0].dataIndex].mois);
    dessiner(id, {
      type: 'bar',
      data: {
        labels: donnees.map(d => nomMois(d.mois)),
        datasets: [{
          data: donnees.map(d => d.valeur), backgroundColor: couleur,
          borderRadius: { topLeft: 4, topRight: 4 }, borderSkipped: 'start',
          maxBarThickness: 36, categoryPercentage: 0.8, barPercentage: 0.9,
        }],
      },
      options: o,
    });
  }

  /* Barres côte à côte (ex. Dépenses / Épargne), même axe, avec légende. */
  function barresGroupees(id, series) {
    const o = base();
    o.scales = axes();
    o.plugins.legend = { display: true, position: 'top', align: 'end', labels: { boxWidth: 12, boxHeight: 12, useBorderRadius: true, borderRadius: 3 } };
    o.plugins.tooltip.displayColors = true;
    o.plugins.tooltip.callbacks.title = items => nomMois(series[0].donnees[items[0].dataIndex].mois);
    o.plugins.tooltip.callbacks.label = c => ` ${c.dataset.label} : ${euros.format(c.parsed.y)}`;
    dessiner(id, {
      type: 'bar',
      data: {
        labels: series[0].donnees.map(d => nomMois(d.mois)),
        datasets: series.map(s => ({
          label: s.nom, data: s.donnees.map(d => d.valeur), backgroundColor: s.couleur,
          borderRadius: 4, borderSkipped: 'start', maxBarThickness: 26,
          categoryPercentage: 0.8, barPercentage: 0.92,
        })),
      },
      options: o,
    });
  }

  function donut(id, parts) {
    const o = base();
    o.interaction = { mode: 'nearest', intersect: true };
    o.plugins.tooltip.displayColors = true;
    o.plugins.tooltip.callbacks.label = c => ` ${c.label} : ${euros.format(c.parsed)}`;
    o.cutout = '62%';
    dessiner(id, {
      type: 'doughnut',
      data: {
        labels: parts.map(p => p.categorie),
        datasets: [{ data: parts.map(p => p.valeur), backgroundColor: parts.map(p => p.couleur), borderColor: css('--surface'), borderWidth: 2 }],
      },
      options: o,
    });
  }

  function toutDetruire() { Object.keys(instances).forEach(k => { instances[k].destroy(); delete instances[k]; }); }

  return { barres, barresGroupees, donut, toutDetruire, euros, nomMois, css };
})();
