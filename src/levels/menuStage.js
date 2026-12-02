import * as THREE from 'three';
import { Level } from './level.js';
import { buildEnvironment } from '../env.js';
import { mat } from '../materials.js';

/** The little island behind the main menu, where wobblers mill about. */
export class MenuStage extends Level {
  constructor(game) {
    super(game);
    this.type = 'menu';
    this.name = 'Menu';
    this.killY = -40;
    buildEnvironment(this, { center: new THREE.Vector3(0, 0, 0), clouds: 30, gooY: -26 });
    this.gooY = -26;
    const top = [mat('#9fd8ff'), mat('#d8f1ff', { tex: 'pie' }), mat('#9fd8ff')];
    this.cyl({ radius: 10, height: 2, pos: [0, -1, 0], material: top, segments: 56 });
    this.cyl({ radius: 10.6, height: 1.2, pos: [0, -1.8, 0], color: '#ff6fb5', segments: 56, collide: false });
    this.cyl({ radius: 1.5, height: 0.5, pos: [0, 0.25, 0], color: '#ffd23f', segments: 40 });
    this.cyl({ radius: 1.65, height: 0.15, pos: [0, 0.08, 0], color: '#ff8a3d', segments: 40 });
    // a ring of invisible-ish posts so nobody wanders off
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      this.cyl({ radius: 0.25, height: 1.2, pos: [Math.cos(a) * 9.7, 0.6, Math.sin(a) * 9.7], color: i % 2 ? '#ffffff' : '#ff5fa2', segments: 10 });
    }
    this.pillar(0, 0, -2.4, 4, '#c9b8ff');
  }
}
