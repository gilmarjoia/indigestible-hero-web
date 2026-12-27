/**
 * Effects.js — Efeitos cartoon com pool de sprites pixel art.
 *
 * Última etapa do acabamento da Boca (2026-12-16): respingo de
 * saliva, poeirinha de passo/troca de faixa, anel de pouso,
 * sparkle + "+1" na coleta de moeda, ventinho de quase-bateu e
 * explosão de estrelas na morte (sem gore).
 *
 * Regras:
 * - POOL fixo de sprites criado uma vez; nenhum mesh/material por
 *   frame, nenhuma alocação no update.
 * - Texturas desenhadas como mapas de pixel em texto (1 char = 1
 *   pixel), NearestFilter, sem gradiente suave — mesmo idioma dos
 *   sprites do jogo.
 * - Só visual: não toca gameplay, colisões, DDA nem pontuação.
 * - Efeitos curtos e pequenos para não esconder obstáculos.
 */
import * as THREE from 'three';

// ─── Mapas de pixel dos efeitos ──────────────────────────────
// '.' = transparente. Paletas curtas, contorno escuro, blocos.
const MAPS = {
    // Estrela de 4 pontas dourada (sparkle de moeda / morte).
    star: {
        palette: { Y: '#FFE27A', W: '#FFFFFF', O: '#E8A13A' },
        rows: [
            '.......YY.......',
            '.......YY.......',
            '.......YY.......',
            '......YYYY......',
            '......YWWY......',
            '.YYYYYYWWYYYYYY.',
            '.YOOOOOWWOOOOOY.',
            '..OOOOOWWOOOOO..',
            '..OOOOOWWOOOOO..',
            '.YOOOOOWWOOOOOY.',
            '.YYYYYYWWYYYYYY.',
            '......YWWY......',
            '......YYYY......',
            '.......YY.......',
            '.......YY.......',
            '.......YY.......',
        ],
    },
    // Gota de saliva azul com brilho (respingo).
    drop: {
        palette: { B: '#7AD4FF', D: '#2E7FD9', W: '#FFFFFF', K: '#123A5E' },
        rows: [
            '.......KK.......',
            '......KBBK......',
            '......KBBK......',
            '.....KBBBBK.....',
            '.....KBWBBK.....',
            '....KBBBBBBK....',
            '....KBWBBBBK....',
            '...KBBBBBBBBK...',
            '...KBBBBBBBDK...',
            '...KBBBBBBDDK...',
            '....KBBBBDDK....',
            '....KKBBDDKK....',
            '.....KKKKKK.....',
        ],
    },
    // Gota rosa (respingo da língua ao pousar).
    dropPink: {
        palette: { B: '#FF9EBB', D: '#E8385A', W: '#FFFFFF', K: '#5E0F24' },
        rows: [
            '.......KK.......',
            '......KBBK......',
            '......KBBK......',
            '.....KBBBBK.....',
            '.....KBWBBK.....',
            '....KBBBBBBK....',
            '....KBWBBBBK....',
            '...KBBBBBBBBK...',
            '...KBBBBBBBDK...',
            '...KBBBBBBDDK...',
            '....KBBBBDDK....',
            '....KKBBDDKK....',
            '.....KKKKKK.....',
        ],
    },
    // Poeirinha creme/rosa (passo, troca de faixa, pouso).
    puff: {
        palette: { C: '#FFE9D6', P: '#FFC2D1', K: '#8A4A5E' },
        rows: [
            '................',
            '.....KKKK.......',
            '...KKCCCCKK.....',
            '..KCCCCCCCCK....',
            '.KCCPPCCCCCCK...',
            '.KCCCCCCCCPPK...',
            'KCCCCCCCCCCCCK..',
            'KCPPCCCCCCCCCK..',
            '.KCCCCCCCCCCK...',
            '..KKCCCCCCKK....',
            '....KKKKKK......',
        ],
    },
    // Anel de impacto achatado (pouso).
    ring: {
        palette: { W: '#FFFFFF', P: '#FFD1DE', K: '#8A4A5E' },
        rows: [
            '......KKKKKKKKKKKK......',
            '...KKKWWWWWWWWWWWWKKK...',
            '.KKWWPPPPPPPPPPPPPPWWKK.',
            'KWWPP................PPWWK',
            'KWPP..................PPWK',
            '.KKWWPPPPPPPPPPPPPPWWKK.',
            '...KKKWWWWWWWWWWWWKKK...',
            '......KKKKKKKKKKKK......',
        ],
    },
    // Linhas de vento (quase-bateu), apontando para a esquerda;
    // espelhado via escala X negativa quando o obstáculo está do
    // outro lado.
    whoosh: {
        palette: { W: '#FFFFFF', B: '#BDEBFF', K: '#2E5E7A' },
        rows: [
            'KKKKKKKKKKKK............',
            'KWWWWWWWWWWKKK..........',
            '.KKKKKKKKKKKKK..........',
            '....KKKKKKKKKKKKKKKK....',
            '...KBBBBBBBBBBBBBBKKK...',
            '....KKKKKKKKKKKKKKKK....',
            'KKKKKKKKKK..............',
            'KWWWWWWWWKKK............',
            '.KKKKKKKKKK.............',
        ],
    },
    // "+1" dourado desenhado em blocos (coleta de moeda).
    plusOne: {
        palette: { Y: '#FFD94D', O: '#E8A13A', K: '#4A2A05', W: '#FFF6D8' },
        rows: [
            '..KK......KKK...',
            '..KYK....KWWYK..',
            '..KYK...KYWWYK..',
            'KKYYYKK.KYKKKYK.',
            'KYYYYYK....KYK..',
            'KKYYYKK....KYK..',
            '..KYK......KYK..',
            '..KYK......KYK..',
            '..KKK....KKKYK..',
            '.........KYYYYK.',
            '.........KKKKKK.',
        ],
    },
    // Estrelinha de impacto (morte / quase-bateu), 5 pontas.
    burst: {
        palette: { Y: '#FFD94D', O: '#FF8A3A', K: '#5E2A05' },
        rows: [
            '.......KK.......',
            '......KYYK......',
            '......KYYK......',
            'KKKKKKKYYKKKKKKK',
            'KYYYYYYYYYYYYYYK',
            '.KYYOOOOOOOOYYK.',
            '..KYYOOOOOOYYK..',
            '...KYYYYYYYYK...',
            '..KYYK.KKK.KYYK.',
            '.KYYK......KYYK.',
            'KYYK........KYYK',
            'KKK..........KKK',
        ],
    },

    // Pipoca estourada (armadura quebrando / transformação).
    popcorn: {
        palette: { C: '#FFE9C4', W: '#FFFFFF', O: '#E8A13A', K: '#7A4A12' },
        rows: [
            '.....KKKK.......',
            '...KKCCCCKK.....',
            '..KCCWWCCCCK....',
            '.KCCWWCCCCCCK...',
            '.KCCCCCCOOCCK...',
            'KCCCCCCCOOOOCK..',
            'KCCOOCCCCCCCCK..',
            '.KCCCCCCCCCCK...',
            '..KKCCCCCCKK....',
            '....KKKKKK......',
        ],
    },
    // Coração (Segunda Vida: coleta e renascimento).
    heart: {
        palette: { R: '#F22E4C', D: '#B3122F', W: '#FFFFFF', K: '#5E0F24' },
        rows: [
            '..KKK....KKK..',
            '.KRRRK..KRRRK.',
            'KRWRRRKRRRRRDK',
            'KRWRRRRRRRRRDK',
            '.KRRRRRRRRRDK.',
            '..KRRRRRRRDK..',
            '...KRRRRRDK...',
            '....KRRRDK....',
            '.....KRDK.....',
            '......KK......',
        ],
    },
    // "+2" dourado (coleta com o power-up 2x ativo).
    plusTwo: {
        palette: { Y: '#FFD94D', O: '#E8A13A', K: '#4A2A05', W: '#FFF6D8' },
        rows: [
            '..KK......KKK...',
            '..KYK....KWWYK..',
            '..KYK...KYKKKYK.',
            'KKYYYKK.....KYK.',
            'KYYYYYK....KYK..',
            'KKYYYKK...KYK...',
            '..KYK....KYK....',
            '..KYK...KYK.....',
            '..KKK...KYYYYYK.',
            '........KKKKKKK.',
        ],
    },
    // Faísca magnética azul (ímã ativo / ativação).
    sparkBlue: {
        palette: { B: '#7AD4FF', D: '#2E7FD9', W: '#FFFFFF' },
        rows: [
            '.......BB.......',
            '.......BB.......',
            '......BBBB......',
            '......BWWB......',
            '.BBBBBBWWBBBBBB.',
            '.BDDDDDWWDDDDDB.',
            '..DDDDDWWDDDDD..',
            '.BDDDDDWWDDDDDB.',
            '.BBBBBBWWBBBBBB.',
            '......BWWB......',
            '......BBBB......',
            '.......BB.......',
            '.......BB.......',
        ],
    },
};

function textureFromMap(map) {
    const h = map.rows.length;
    const w = Math.max(...map.rows.map(r => r.length));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    map.rows.forEach((row, y) => {
        for (let x = 0; x < row.length; x++) {
            const col = map.palette[row[x]];
            if (!col) continue;
            g.fillStyle = col;
            g.fillRect(x, y, 1, 1);
        }
    });
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    return { tex, aspect: w / h };
}

const POOL_SIZE = 72;

export class Effects {
    constructor(scene) {
        this._tex = {};
        for (const [name, map] of Object.entries(MAPS)) {
            this._tex[name] = textureFromMap(map);
        }
        this._pool = [];
        for (let i = 0; i < POOL_SIZE; i++) {
            const sp = new THREE.Sprite(new THREE.SpriteMaterial({
                transparent: true, opacity: 0, depthWrite: false,
            }));
            sp.visible = false;
            sp.renderOrder = 20;
            sp.userData = {
                t: 1, life: 0.5, vx: 0, vy: 0, vz: 0, grav: 0,
                size: 0.5, grow: 0, spin: 0, aspect: 1, flip: 1,
                fadePow: 1,
            };
            scene.add(sp);
            this._pool.push(sp);
        }
        this._idx = 0;
        this._stepSide = 1;
        // Escala de partículas do nível gráfico das opções
        // (1 = cheio; Alta 1,5; Média 0,6; Baixa 0,3). Só
        // visual: gameplay e colisões não sabem disso.
        this.particleScale = 1;
    }

    /** Quantidade de partículas de um efeito, já escalada. */
    _n(count) {
        return Math.max(1, Math.round(count * this.particleScale));
    }

    /** Sonda: partículas vivas agora. */
    get activeCount() {
        return this._pool.reduce((n, sp) => n + (sp.visible ? 1 : 0), 0);
    }

    /** Pega o próximo sprite do pool (recicla o mais antigo). */
    _spawn(kind, pos, opts = {}) {
        const sp = this._pool[this._idx++ % POOL_SIZE];
        const u = sp.userData;
        const { tex, aspect } = this._tex[kind];
        sp.material.map = tex;
        sp.material.rotation = opts.rotation ?? 0;
        sp.material.opacity = 1;
        sp.position.copy(pos);
        if (opts.dx) sp.position.x += opts.dx;
        if (opts.dy) sp.position.y += opts.dy;
        if (opts.dz) sp.position.z += opts.dz;
        u.t = 0;
        u.life = opts.life ?? 0.5;
        u.vx = opts.vx ?? 0;
        u.vy = opts.vy ?? 0;
        u.vz = opts.vz ?? 0;
        u.grav = opts.grav ?? 0;
        u.size = opts.size ?? 0.5;
        u.grow = opts.grow ?? 0;
        u.spin = opts.spin ?? 0;
        u.aspect = aspect;
        u.flip = opts.flip ?? 1;
        u.fadePow = opts.fadePow ?? 1;
        u.alpha = opts.alpha ?? 1;
        sp.scale.set(u.size * aspect * u.flip, u.size, 1);
        sp.visible = true;
        return sp;
    }

    /**
     * @param {number} dt
     * @param {number} [refZ] — z do jogador: efeito que ficou para
     *   trás dele some rápido, para não inchar no primeiro plano
     *   ao passar pela câmera.
     */
    update(dt, refZ) {
        if (dt <= 0) return;
        for (const sp of this._pool) {
            const u = sp.userData;
            if (u.t >= 1) continue;
            if (refZ !== undefined && sp.position.z < refZ - 1.6) {
                u.t = Math.max(u.t, 0.86);
            }
            u.t = Math.min(1, u.t + dt / u.life);
            const t = u.t;
            sp.position.x += u.vx * dt;
            sp.position.y += u.vy * dt;
            sp.position.z += u.vz * dt;
            u.vy -= u.grav * dt;
            const s = Math.max(0.01, u.size * (1 + u.grow * t));
            sp.scale.set(s * u.aspect * u.flip, s, 1);
            if (u.spin) sp.material.rotation += u.spin * dt;
            sp.material.opacity = (u.alpha ?? 1) * Math.pow(1 - t, u.fadePow);
            if (t >= 1) sp.visible = false;
        }
    }

    /** Coleta de moeda: estrelas douradas + "+1" subindo. */
    coinCollect(pos, value = 1) {
        // 4 estrelas (eram 6): com caminho frequente a coleta é
        // contínua e o pool de 72 não pode virar parede de
        // sparkle escondendo o obstáculo seguinte.
        for (let k = 0; k < this._n(4); k++) {
            const ang = (k / 4) * Math.PI * 2 + Math.random() * 0.5;
            this._spawn('star', pos, {
                life: 0.45, size: 0.42, grow: -0.5, spin: 7,
                vx: Math.cos(ang) * 1.7, vy: 1.4 + Math.sin(ang) * 1.5,
                grav: 3.5,
            });
        }
        this._spawn(value > 1 ? 'plusTwo' : 'plusOne', pos, {
            life: 0.8, size: 0.55, grow: 0.35, dy: 0.55,
            vy: 1.6, fadePow: 0.6,
        });
    }

    /** Respingo: gotas em arco (saliva azul ou rosa da língua). */
    splash(pos, kind = 'drop', count = 8, power = 1) {
        for (let k = 0; k < this._n(count); k++) {
            const ang = (k / count) * Math.PI * 2 + Math.random() * 0.7;
            const r = (0.9 + Math.random() * 1.1) * power;
            this._spawn(kind, pos, {
                life: 0.5, size: 0.3 + Math.random() * 0.14, grow: -0.3,
                dy: 0.15,
                vx: Math.cos(ang) * r, vz: Math.sin(ang) * r * 0.6,
                vy: (2.0 + Math.random() * 1.4) * power, grav: 8,
            });
        }
    }

    /** Pouso de pulo: anel achatado + respingo (Boca) ou poeira. */
    land(pos, biome) {
        this._spawn('ring', pos, {
            life: 0.36, size: 0.45, grow: 1.3, dy: -0.42, fadePow: 0.7, alpha: 0.85,
        });
        if (biome === 'boca' || biome === 'esofago') {
            this.splash(pos, 'dropPink', 5, 0.7);
        }
        else this.dust(pos, 5, 0.9);
    }

    /** Poeirinha em leque rente ao chão. */
    dust(pos, count = 4, power = 1) {
        for (let k = 0; k < this._n(count); k++) {
            const side = k % 2 === 0 ? -1 : 1;
            this._spawn('puff', pos, {
                life: 0.42, size: 0.26, grow: 0.9, dy: -0.38, alpha: 0.85,
                dx: side * 0.22,
                vx: side * (0.8 + Math.random() * 0.7) * power,
                vz: -0.8 * power,
                vy: 0.35, fadePow: 0.8,
            });
        }
    }

    /** Poeirinha de um passo (alterna o lado do pé). */
    step(pos) {
        this._stepSide *= -1;
        this._spawn('puff', pos, {
            life: 0.36, size: 0.19, grow: 0.9, dy: -0.45, alpha: 0.8,
            dx: this._stepSide * 0.24,
            vx: this._stepSide * 0.5, vz: -1.1, vy: 0.25, fadePow: 0.8,
        });
    }

    /** Troca de faixa: poeira empurrada para o lado oposto. */
    laneChange(pos, dirSign) {
        for (let k = 0; k < this._n(4); k++) {
            this._spawn('puff', pos, {
                life: 0.4, size: 0.24, grow: 0.9, dy: -0.4, alpha: 0.85,
                vx: -dirSign * (1.0 + Math.random() * 0.8),
                vz: -0.6, vy: 0.3 + k * 0.12, fadePow: 0.8,
            });
        }
    }

    /** Pulo: poeirinha para baixo. */
    jump(pos) {
        this.dust(pos, 4, 0.8);
    }

    /** Tobogã do Esôfago: spray de muco rosa para trás/lados.
     *  Na descida íngreme (2026-12-27) o spray é mais denso e
     *  voa mais para trás/morro acima — leitura de velocidade
     *  sem mexer na velocidade real. */
    tobogganSpray(pos) {
        for (let k = 0; k < this._n(7); k++) {
            const side = k % 2 === 0 ? -1 : 1;
            this._spawn('dropPink', pos, {
                life: 0.46, size: 0.20 + (k % 3) * 0.05, grow: -0.2,
                dx: side * (0.28 + (k % 3) * 0.12), dy: -0.42,
                vx: side * (0.8 + (k % 3) * 0.4), vz: -3.1,
                vy: 0.75, grav: 5, fadePow: 0.8,
            });
        }
    }

    /** Deslize: poeira arrastada para trás. */
    slide(pos) {
        for (let k = 0; k < this._n(5); k++) {
            this._spawn('puff', pos, {
                life: 0.42, size: 0.25, grow: 0.9, dy: -0.35, alpha: 0.85,
                dx: (k - 2) * 0.16, vz: -1.6, vy: 0.4, fadePow: 0.8,
            });
        }
    }

    /**
     * Quase-bateu: linhas de vento do lado do obstáculo.
     * side = sinal de (obstáculo − jogador) em X de mundo.
     */
    nearMiss(pos, side) {
        this._spawn('whoosh', pos, {
            life: 0.32, size: 0.34, grow: 0.4, dy: 0.25, alpha: 0.9,
            dx: side * 0.75, flip: side > 0 ? -1 : 1,
            vz: -2.2, fadePow: 0.7,
        });
        this._spawn('star', pos, {
            life: 0.35, size: 0.36, grow: -0.4, spin: 8,
            dx: side * 0.65, dy: 0.55, vy: 0.8,
        });
    }

    /** Morte cartoon: explosão de estrelas, sem gore. */
    deathBurst(pos) {
        this._spawn('burst', pos, {
            life: 0.55, size: 1.1, grow: 0.6, dy: 0.3, fadePow: 0.6,
        });
        for (let k = 0; k < this._n(10); k++) {
            const ang = (k / 10) * Math.PI * 2 + Math.random() * 0.4;
            this._spawn('star', pos, {
                life: 0.7, size: 0.5, grow: -0.5, spin: 9,
                dy: 0.3,
                vx: Math.cos(ang) * 2.4, vy: 2.2 + Math.sin(ang) * 1.8,
                grav: 5,
            });
        }
        this.dust(pos, 6, 1.2);
    }
    // ─── Power-ups (2026-12-19) ────────────────────────────────

    /** Ativação genérica: estrelas douradas/claras em volta. */
    powerupBurst(pos, golden = true) {
        for (let k = 0; k < this._n(10); k++) {
            const ang = (k / 10) * Math.PI * 2;
            this._spawn('star', pos, {
                life: 0.55, size: golden ? 0.5 : 0.44, grow: -0.4,
                spin: 8, dy: 0.25,
                vx: Math.cos(ang) * 2.2, vy: 1.8 + Math.sin(ang) * 1.6,
                grav: 4,
            });
        }
    }

    /** Ímã ativando: faíscas azuis convergindo. */
    magnetBurst(pos) {
        for (let k = 0; k < this._n(10); k++) {
            const ang = (k / 10) * Math.PI * 2;
            this._spawn('sparkBlue', pos, {
                life: 0.5, size: 0.42, grow: -0.5, spin: 6, dy: 0.25,
                dx: Math.cos(ang) * 1.1,
                vx: -Math.cos(ang) * 2.4, vy: 1.2 + Math.sin(ang),
            });
        }
    }

    /** Faísca magnética ambiente enquanto o ímã está ativo. */
    magnetSpark(pos) {
        this._spawn('sparkBlue', pos, {
            life: 0.4, size: 0.3, grow: -0.5, spin: 7,
            dx: (Math.random() - 0.5) * 1.6, dy: Math.random() * 0.8,
            vy: 0.7,
        });
    }

    /** Brilho dourado ambiente do 2x ativo. */
    goldSpark(pos) {
        this._spawn('star', pos, {
            life: 0.45, size: 0.34, grow: -0.5, spin: 7,
            dx: (Math.random() - 0.5) * 1.5, dy: Math.random() * 0.9,
            vy: 0.9,
        });
    }

    /** Pipoca ambiente da armadura vestida. */
    popcornSpark(pos) {
        this._spawn('popcorn', pos, {
            life: 0.5, size: 0.3, grow: -0.3, spin: 5,
            dx: (Math.random() - 0.5) * 1.7, dy: Math.random() * 0.7,
            vy: 0.6, grav: 2,
        });
    }

    /** Transformação/quebra da armadura: pipoca voando. */
    popcornBurst(pos, count = 14) {
        for (let k = 0; k < this._n(count); k++) {
            const ang = (k / count) * Math.PI * 2 + Math.random() * 0.5;
            this._spawn('popcorn', pos, {
                life: 0.65, size: 0.42, grow: -0.25, spin: 9,
                dy: 0.25,
                vx: Math.cos(ang) * 2.6,
                vy: 2.4 + Math.sin(ang) * 1.7, grav: 7,
            });
        }
    }

    /** Segunda Vida: corações subindo (coleta e renascimento). */
    heartBurst(pos, count = 12) {
        for (let k = 0; k < this._n(count); k++) {
            const ang = (k / count) * Math.PI * 2 + Math.random() * 0.5;
            this._spawn('heart', pos, {
                life: 0.85, size: 0.44, grow: 0.25, dy: 0.3,
                vx: Math.cos(ang) * 1.7,
                vy: 2.2 + Math.random() * 1.2, grav: 1.5,
            });
        }
        this.powerupBurst(pos, false);
    }

    /** Avanço Rápido ativando: linhas de vento para trás. */
    speedBurst(pos) {
        for (let k = 0; k < this._n(6); k++) {
            this._spawn('whoosh', pos, {
                life: 0.4, size: 0.4, grow: 0.5,
                dx: (k % 2 === 0 ? -1 : 1) * (0.5 + Math.random() * 0.6),
                dy: Math.random() * 0.7, vz: -5, alpha: 0.9,
            });
        }
    }

    /** Rastro contínuo do Avanço Rápido. */
    speedTrail(pos) {
        this._spawn('whoosh', pos, {
            life: 0.3, size: 0.36, grow: 0.6,
            dx: (Math.random() - 0.5) * 1.3,
            dy: Math.random() * 0.6 - 0.1, vz: -6, alpha: 0.75,
            flip: Math.random() < 0.5 ? -1 : 1,
        });
        this._spawn('puff', pos, {
            life: 0.35, size: 0.24, grow: 0.9, dy: -0.42, alpha: 0.8,
            dx: (Math.random() - 0.5) * 0.5, vz: -2.5, vy: 0.3,
        });
    }
}
