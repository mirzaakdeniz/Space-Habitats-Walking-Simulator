import type { HabitatCardMeta, HabitatId } from '../core/types';

export const HABITAT_CARDS: HabitatCardMeta[] = [
  {
    id: 'mars_magician',
    key: '1',
    tag: '2024 IEEE PAPER · LIVE',
    title: 'MAGICIAN Mars Centrifuge (7-Module)',
    accent: '#ff8c4a',
    specs:
      'Elysium Planitia · 33.1 m Radius\n5.00 RPM · 17.3 m/s · 67.7° Cant\n7 Walkable Modules · Plasma Broom\n16 Pylons · Untwisting Ramps\n7 KRUSTY Reactors · Solar · Rocket',
    available: true,
  },
  {
    id: 'lunar_lava_tube',
    key: '2',
    tag: 'LUNAR SURFACE · LIVE',
    title: 'Lunar Lava Tube Habitat',
    accent: '#48e8ff',
    specs:
      'Marius Hills Pit · 0.165g Moon Gravity\n-40 m Deep Basalt Cavern · 17°C\n50 m Surface Geodesic Dome (Blender)\nOpen-Top 2-Button Platform Elevator\nVillage Park · Hydroponics · ISRU',
    available: true,
  },
  {
    id: 'martian_maglev',
    key: '3',
    tag: 'UNDERGROUND RING · LIVE',
    title: 'Martian Crater Maglev (Ares Express)',
    accent: '#ffbd5c',
    specs:
      '-12 m Underground Tunnel · 600 m Ring\n4.5 m Regolith Shield (0.08 mSv/day)\n3 Articulated Curved Cars (Blender)\n187.8 km/h Cruise · 67.7° Bank · 1.000g\n[X] X-Ray Vision · [C] Ground-Fixed Cams',
    available: true,
  },
  {
    id: 'von_braun',
    key: '4',
    tag: 'ORBITAL CLASSIC · LIVE',
    title: '1952 Von Braun Rotating Wheel',
    accent: '#8ae8ff',
    specs:
      '76.2 m Outer Diameter · 18.0 m Wide\n3.00 RPM Authentic (0.364g Deck A)\n2001 / Portal 2 White-Space Interior\nTwin Glass Spoke Elevators · 0G Hub\n1,730 km Orbit · Blue Marble Earth',
    available: true,
  },
];

export class LauncherMenu {
  public readonly el: HTMLDivElement;
  private readonly onSelect: (id: HabitatId) => void;
  private readonly boundKeyDown: (e: KeyboardEvent) => void;

  constructor(parent: HTMLElement, onSelect: (id: HabitatId) => void) {
    this.onSelect = onSelect;
    this.el = document.createElement('div');
    this.el.className = 'launcher-overlay';

    const inner = document.createElement('div');
    inner.className = 'launcher-inner';

    const header = document.createElement('header');
    header.className = 'launcher-header';
    header.innerHTML = `
      <h1 class="launcher-title">SPACE WALKING SIMULATOR</h1>
      <p class="launcher-subtitle">TypeScript · Three.js · Rapier3D — Select a Scientifically Accurate Habitat to Launch</p>
    `;
    inner.appendChild(header);

    const grid = document.createElement('div');
    grid.className = 'launcher-grid';
    for (const card of HABITAT_CARDS) {
      grid.appendChild(this.makeCard(card));
    }
    inner.appendChild(grid);

    const footer = document.createElement('footer');
    footer.className = 'launcher-footer';
    footer.innerHTML = `
      <span>Press <strong>[1]–[4]</strong> to Launch — All 4 Habitats Live · 100% Original Code &amp; CC0/NASA Assets</span>
    `;
    inner.appendChild(footer);

    this.el.appendChild(inner);
    parent.appendChild(this.el);

    this.boundKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'Digit1') {
        this.onSelect('mars_magician');
      } else if (e.code === 'Digit2') {
        this.onSelect('lunar_lava_tube');
      } else if (e.code === 'Digit3') {
        this.onSelect('martian_maglev');
      } else if (e.code === 'Digit4' || e.code === 'Enter') {
        this.onSelect('von_braun');
      }
    };
    window.addEventListener('keydown', this.boundKeyDown);
  }

  private makeCard(card: HabitatCardMeta): HTMLElement {
    const el = document.createElement('article');
    el.className = `habitat-card ${card.available ? 'habitat-card--active' : 'habitat-card--pending'}`;
    el.style.setProperty('--accent', card.accent);

    const tag = document.createElement('div');
    tag.className = 'card-tag';
    tag.textContent = `[${card.key}]  ${card.tag}`;
    el.appendChild(tag);

    const title = document.createElement('h2');
    title.className = 'card-title';
    title.textContent = card.title;
    el.appendChild(title);

    const divider = document.createElement('div');
    divider.className = 'card-divider';
    el.appendChild(divider);

    const specs = document.createElement('pre');
    specs.className = 'card-specs';
    specs.textContent = card.specs;
    el.appendChild(specs);

    const btn = document.createElement('button');
    btn.className = 'card-launch-btn';
    btn.type = 'button';
    if (card.available) {
      btn.textContent = `LAUNCH [${card.key}]`;
      btn.addEventListener('click', () => this.onSelect(card.id));
    } else {
      btn.disabled = true;
      btn.textContent = card.phaseBadge ?? 'COMING SOON';
    }
    el.appendChild(btn);

    return el;
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.boundKeyDown);
    this.el.remove();
  }
}
