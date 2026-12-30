/**
 * Biomes.js — Obstacle factory functions for each biome
 *
 * MIGRAÇÃO PIXEL ART (2026-12-07): os obstáculos deixaram de ser
 * geometria 3D (MeshToonMaterial/MeshPhysicalMaterial) e passaram a ser
 * SPRITES de pixel art — planos billboard com texturas geradas a partir
 * de MAPAS DE PIXEL ART em texto (src/sprites/obstacles.js: 1 char =
 * 1 pixel + paleta), com NearestFilter e alphaTest. É isso que faz o
 * jogo parecer pixel art 16-bit de verdade, e não "3D pixelizado".
 *
 * NADA DE REGRA MUDOU: cada obstáculo tem o MESMO AABB (hw/hh/hd), a
 * MESMA posição de ativação e o MESMO comportamento de animação de
 * antes — só o visual mudou. O dente molar 3D (createMolarMesh) continua
 * existindo: o SceneManager usa o mesmo na decoração da Boca.
 *
 * TRAÇADO (2026-12-15): o ChunkManager ativa cada obstáculo já
 * transformado pelo traçado (curvas/morros): pos.y = elevação da
 * pista + 0,6. Cada classe guarda _groundY = pos.y - 0,6 e soma sua
 * altura lógica de sempre — AABB e regras intactos.
 *
 * Each obstacle has:
 *   mesh        — THREE.Sprite (billboard pixel art)
 *   aabb        — { x,y,z, hw,hh,hd } AABB half-extents (inalterado)
 *   activate(pos, type)
 *   deactivate()
 *   update?()
 */
import * as THREE from 'three';
import { createToonMaterial } from '../rendering/ToonMaterial.js';
import { getObstacleTexture, getObstacleDef, getBocaSceneTexture, getEsofagoSceneTexture, getEstomagoSceneTexture } from '../sprites/index.js';
import { trackCenterX, trackSlopeY } from '../world/TrackPath.js';

// ─── Geometry cache (só para o molar 3D da decoração) ────────
const _geoCache = {};
function cachedGeo(key, fn) {
    if (!_geoCache[key]) _geoCache[key] = fn();
    return _geoCache[key];
}

/**
 * Dente molar de verdade (exportado: o SceneManager usa o mesmo na
 * decoração da Boca). Coroa com 4 cúspides + 2 raízes, esmalte branco
 * levemente amarelado. "Para cima" = cúspides para cima; para pendurar
 * no teto, gire o grupo π em X. Altura total ~1,2 m.
 *
 * Esmalte em MeshToonMaterial (não físico): o físico com clearcoat
 * ficava cinza-acizentado nas faces viradas para longe da luz, e o
 * dente precisa ser BRANCO e legível em qualquer bioma. As raízes
 * só existem quando `roots: true` — no dente pendurado elas ficariam
 * para cima como duas "chaminés" (visto na captura), então o dente
 * pendurado é só coroa + cúspides.
 */
export function createMolarMesh({ roots = true } = {}) {
    const group = new THREE.Group();
    const enamel = createToonMaterial(0xFFF6E0);
    const crown = new THREE.Mesh(
        cachedGeo('molarCrown', () => new THREE.BoxGeometry(0.8, 0.45, 0.6)),
        enamel,
    );
    crown.position.y = 0.25;
    group.add(crown);
    const cuspGeo = cachedGeo('molarCusp', () => new THREE.SphereGeometry(0.26, 10, 8));
    for (const [cx, cz] of [[-0.2, -0.16], [0.2, -0.16], [-0.2, 0.16], [0.2, 0.16]]) {
        const cusp = new THREE.Mesh(cuspGeo, enamel);
        cusp.position.set(cx, 0.56, cz);
        cusp.scale.set(1, 0.9, 1);
        group.add(cusp);
    }
    if (roots) {
        const rootGeo = cachedGeo('molarRoot', () => new THREE.CylinderGeometry(0.13, 0.09, 0.4, 8));
        for (const rx of [-0.2, 0.2]) {
            const root = new THREE.Mesh(rootGeo, enamel);
            root.position.set(rx, -0.18, 0);
            group.add(root);
        }
    }
    return group;
}

// ─── Base de sprite pixel art ───────────────────────────────
// Cria o THREE.Sprite de um obstáculo a partir do mapa de pixels:
// textura gerada em runtime (NearestFilter), transparência com
// alphaTest (descarta os pixels vazios) e o tamanho no mundo definido
// em src/sprites/obstacles.js (cobre o AABB de colisão).
function _makeSprite(type) {
    const def = getObstacleDef(type);
    const mat = new THREE.SpriteMaterial({
        // O dente-obstáculo usa a variante de raiz estreita do
        // dente superior da Boca (silhueta reconhecível, sem bloco
        // de gengiva flutuando ao descer); AABB inalterado.
        map: type === 'tooth' ? getBocaSceneTexture('obstacleTooth') : getObstacleTexture(type),
        transparent: true,
        alphaTest: 0.5,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(def.spriteW, def.spriteH, 1);
    sprite.center.set(0.5, 0.5);
    sprite.visible = false;
    return sprite;
}

// Desvanece obstáculo do Esôfago depois que ele passa o jogador e
// antes de encostar na câmera (5,75 m atrás): billboard cruzando o
// plano da câmera vira cortina gigante. Só visual; AABB intacto.
function _cameraFade(dist) {
    return Math.max(0, Math.min(1, (dist + 3.2) / 2.6));
}

// Sombras/corredores deitados NA inclinação da pista: na descida
// íngreme do Esôfago (-0,44 m/m) a sombra horizontal afundava
// metade no chão e flutuava a outra — o aviso sumia justamente
// onde ele precisa ser lido. Só visual; AABB intacto.
function _floorPitch(z) {
    return -Math.PI / 2 - Math.atan(trackSlopeY(z));
}

// ─── Obstacle types (sprites) ───────────────────────────────

class ToothObstacle {
    constructor(scene) {
        // Dente = sprite pixel do molar pendurado (cúspides para
        // baixo, desenhado assim no mapa — sem rotação). AABB igual
        // ao anterior (não muda a regra: dente alto, só desvia).
        // REFINAMENTO DA BOCA (2026-12-12): na Boca o dente fica
        // recolhido junto à mandíbula superior e SÓ desce sobre a
        // pista durante o fechamento da mastigação (chewState do
        // BocaModule), com sombra + tremida de aviso antes. O AABB
        // (hw/hh/hd) é o mesmo — só a altura acompanha o visual, como
        // já acontecia com a onda peristáltica. Fora da Boca (não há
        // 'tooth' em outros chunks), comportamento original.
        this.mesh = _makeSprite('tooth');
        this._baseScaleX = this.mesh.scale.x;
        this._baseScaleY = this.mesh.scale.y;
        this._variant = 'tooth';
        this.aabb = { x: 0, y: 0, z: 0, hw: 0.4, hh: 0.7, hd: 0.4 };
        // Deslocamento vertical do centro do AABB vs mesh: só a
        // dobra do Esôfago usa (ver _applyVariant).
        this._aabbDy = 0;
        this._biome = null;
        this._baseX = 0;
        // Sombra de aviso no chão da língua.
        this._shadow = new THREE.Mesh(
            cachedGeo('toothShadow', () => new THREE.CircleGeometry(0.58, 16)),
            new THREE.MeshBasicMaterial({
                color: 0x2A050B, transparent: true, opacity: 0,
                depthWrite: false,
            }),
        );
        this._shadow.rotation.x = -Math.PI / 2;
        this._shadow.visible = false;
        // Faixa clara no chão sob a dobra (Esôfago): o "corredor"
        // de passagem por baixo, acende com o aviso. É o sinal
        // oposto ao da onda (sombra larga e quente no chão).
        this._gapLight = new THREE.Mesh(
            cachedGeo('foldGapLight', () => new THREE.CircleGeometry(0.5, 16)),
            new THREE.MeshBasicMaterial({
                color: 0xFFD9C0, transparent: true, opacity: 0,
                depthWrite: false,
            }),
        );
        this._gapLight.rotation.x = -Math.PI / 2;
        this._gapLight.visible = false;
        scene.add(this.mesh, this._shadow, this._gapLight);
    }
    /** Variante visual atual (tooth na Boca / tissueFold no Esôfago). */
    get variant() { return this._variant; }
    _applyVariant(biome) {
        // ESÔFAGO NÃO TEM DENTES: o slot 'tooth' dos chunks do
        // Esôfago vira DOBRA DE TECIDO pendurada do teto do túnel
        // (contração que fecha a faixa por cima — desliza por
        // baixo), mesmo AABB e mesma altura lógica. O sprite é alto
        // e o centro é deslocado para a raiz sumir dentro do teto:
        // sem ilha flutuante em nenhum ângulo.
        this._variant = biome === 'esofago' ? 'tissueFold' : 'tooth';
        if (this._variant === 'tissueFold') {
            this.mesh.material.map = getEsofagoSceneTexture('tissueFold');
            // Raiz sólida bem dentro do teto (auditoria 2026-12-17:
            // sem franja preta nem vão). Iteração da prova: sprite
            // menor (2,5 × 6,6 m; antes 3,6 × 8,6) — a ponta fica
            // na mesma altura e a raiz ainda entra no teto, mas ele
            // não vira cortina gigante ao passar pela câmera.
            // alphaTest baixo permite desvanecer ao passar o jogador
            // (ver update); só visual: AABB e altura lógica intactos.
            // Ponta visual a 0,79 m do chão (centro do sprite a
            // 1,30 m, âncora a 8% da base de 6,4 m: 1,30 − 0,512).
            // CORREÇÃO DE COLISÃO (2026-12-18, relato do usuário:
            // "mesmo abaixando tá acontecendo colisão"): o fundo do
            // AABB ficava a 0,60 m — 0,19 m ABAIXO da ponta que o
            // jogador vê — e o topo do grão deslizando é 0,55 m:
            // margem de só 0,05 m no plano, que a inclinação do
            // morro comia inteira (ver collidesAABB). Agora o fundo
            // do AABB é a própria ponta visual (0,79 m, topo
            // mantido a 2,00 m): margem de 0,24 m deslizando, e em
            // pé (topo 1,10 m) ou pulando continua colidindo.
            this.mesh.center.set(0.5, 0.08);
            this.mesh.scale.set(2.0, 6.4, 1);
            this.mesh.material.alphaTest = 0.02;
            this.mesh.material.opacity = 1;
            this.aabb.hh = 0.605;
            this._aabbDy = 0.095;
        } else {
            this.mesh.material.map = getBocaSceneTexture('obstacleTooth');
            this.mesh.center.set(0.5, 0.5);
            this.mesh.scale.set(this._baseScaleX, this._baseScaleY, 1);
            this.mesh.material.alphaTest = 0.5;
            this.mesh.material.opacity = 1;
            this.aabb.hh = 0.7;
            this._aabbDy = 0;
        }
        this._shadow.visible = biome === 'boca' || biome === 'esofago';
        this._gapLight.visible = biome === 'esofago';
    }
    activate(pos, ctx = {}) {
        this._biome = ctx.biome ?? null;
        this._baseX = pos.x;
        this.mesh.position.copy(pos);
        this._groundY = pos.y - 0.6; // elevação da pista no spawn
        this._applyVariant(this._biome);
        this.mesh.position.y = this._groundY + (this._biome === 'boca' ? 3.8 : 1.3);
        this.mesh.visible = true;
        this.mesh.material.color.setHex(0xffffff);
        this._sync();
    }
    deactivate() {
        this.mesh.visible = false;
        this._shadow.visible = false;
        this._gapLight.visible = false;
    }
    update(ctx = {}) {
        // Transição de fase: obstáculos gerados ainda na Boca podem
        // ser encontrados já no Esôfago (e vice-versa) — a variante
        // acompanha o bioma ATUAL para nunca vazar dente no Esôfago.
        if (ctx.biome && ctx.biome !== this._biome) {
            this._biome = ctx.biome;
            this._applyVariant(this._biome);
            if (this._biome !== 'boca') {
                this.mesh.position.y = this._groundY + 1.3;
                this.mesh.position.x = this._baseX;
            }
        }
        if (this._biome === 'esofago') {
            // Contração pendurada: aviso ao se aproximar — sombra
            // cresce na pista, a dobra alarga (aperta) e treme.
            const dist = this.mesh.position.z - (ctx.playerZ ?? this.mesh.position.z - 30);
            const warn = Math.max(0, Math.min(1, 1 - dist / 26));
            this.mesh.position.y = this._groundY + 1.3;
            const pulse = 1 + warn * 0.14
                + Math.sin((ctx.time ?? 0) * 6 + this.mesh.position.z) * 0.03 * warn;
            // Perto do jogador a dobra ENCOLHE visualmente (largura
            // e altura) para nunca virar pilar retangular ocultando
            // o grão na hora de deslizar (auditoria 2026-12-18).
            // Longe ela mantém o tamanho cheio e o sinal; o
            // encolhimento só entra nos últimos metros, quando a
            // ponta pálida e o vão já foram lidos. AABB intacto:
            // mesh.position.y não muda e o fundo visual sobe,
            // abrindo ainda mais o vão sob a ponta.
            const nearRaw = Math.max(0, Math.min(1, (2.6 - dist) / 2.6));
            const near = nearRaw * nearRaw * (3 - 2 * nearRaw);
            this.mesh.scale.set(
                2.0 * pulse * (1 - near * 0.36),
                6.4 * (1 - near * 0.26),
                1,
            );
            // ALINHAMENTO VISUAL=COLISÃO (2026-12-20): encolher a
            // altura com a âncora fixa levantava a ponta visual de
            // 0,79 m para até 0,92 m, mas o fundo do AABB ficava em
            // 0,79 m — 0,13 m de colisão invisível bem na hora de
            // deslizar. Agora o fundo do AABB acompanha a ponta
            // desenhada (topo mantido a 2,00 m): a margem
            // deslizando só CRESCE de perto (0,24 → 0,37 m), e em
            // pé (topo 1,10 m) continua colidindo.
            const tipY = 1.3 - 0.08 * this.mesh.scale.y;
            this.aabb.hh = (2.0 - tipY) / 2;
            this._aabbDy = (tipY + 2.0) / 2 - 1.3;
            // Passou o jogador, desvanece antes de encostar na
            // câmera (5,75 m atrás dele): sem isso o billboard
            // cruza o plano da câmera e vira cortina rosa cobrindo
            // metade da tela (prova anterior). AABB intacto — a
            // colisão já ficou para trás quando o fade começa.
            // E desvanece parcialmente ao encostar no jogador:
            // mesmo colada entre câmera e grão, ela vira véu de
            // tecido (opacidade mínima ~0,32) e o grão deslizando
            // continua visível através dela, com ponta e vão
            // ainda legíveis. Depois de passar, o fade da câmera
            // leva a zero antes do plano da câmera.
            const veil = 1 - near * 0.68;
            const opacity = dist >= 0 ? veil : Math.min(veil, _cameraFade(dist));
            this.mesh.material.opacity = opacity;
            this.mesh.visible = opacity > 0.01;
            // Balanço pendurado (lento) + tremida de aviso (rápida
            // só de perto): movimento de coisa pendurada, oposto
            // ao baixar da crista da onda.
            this.mesh.position.x = this._baseX
                + Math.sin((ctx.time ?? 0) * 2.2 + this.mesh.position.z) * 0.07 * warn
                + (warn > 0.55
                    ? Math.sin((ctx.time ?? 0) * 48 + this.mesh.position.z) * 0.03 * warn
                    : 0);
            // Sombra ESTREITA e alongada sob a ponta + faixa clara
            // central = corredor de passagem. A onda usa sombra
            // LARGA e quente: avisos opostos, sem confundir.
            this._shadow.position.set(this._baseX, this._groundY + 0.05, this.mesh.position.z);
            this._shadow.rotation.x = _floorPitch(this.mesh.position.z);
            this._gapLight.rotation.x = _floorPitch(this.mesh.position.z);
            this._shadow.scale.set(0.38 + warn * 0.26, 0.62 + warn * 0.52, 1);
            this._shadow.material.opacity = (0.16 + warn * 0.38) * opacity;
            this._gapLight.position.set(this._baseX, this._groundY + 0.07, this.mesh.position.z);
            this._gapLight.scale.set(0.34 + warn * 0.20, 0.68 + warn * 0.58, 1);
            this._gapLight.material.opacity = warn * 0.34 * opacity;
            this.mesh.material.color.setHex(0xffffff);
        } else if (this._biome === 'boca' && ctx.chew) {
            const { amount, warning } = ctx.chew;
            // Recolhido (y=3,8: junto ao céu da boca, fundo do AABB
            // acima do topo do pulo) → avançado sobre a pista (y=1,3).
            this.mesh.position.y = this._groundY + 3.8 + (1.3 - 3.8) * amount;
            // Recolhido ele é menor (longe, junto ao céu da boca) e
            // cresce ao descer sobre a pista — só visual, AABB igual.
            const vs = 0.7 + 0.3 * amount;
            this.mesh.scale.set(this._baseScaleX * vs, this._baseScaleY * vs, 1);
            this.mesh.position.x = this._baseX
                + (warning > 0 ? Math.sin((ctx.time ?? 0) * 55 + this.mesh.position.z) * 0.035 * warning : 0);
            // Aviso: sombra cresce/escurece e o dente pisca em amarelo
            // enquanto a mandíbula se prepara para fechar.
            const warn = Math.max(warning, amount);
            this._shadow.position.set(this._baseX, this._groundY + 0.05, this.mesh.position.z);
            const s = 0.85 + warn * 0.95;
            this._shadow.scale.set(s, s, 1);
            this._shadow.material.opacity = 0.18 + warn * 0.38;
            const flash = warning > 0 && Math.floor((ctx.time ?? 0) * 7) % 2 === 0;
            this.mesh.material.color.setHex(
                warning > 0 ? (flash ? 0xFFE27A : 0xFFF3C4) : 0xffffff,
            );
        }
        this._sync();
    }
    _sync() {
        this.aabb.x = this.mesh.position.x;
        this.aabb.y = this.mesh.position.y + this._aabbDy;
        this.aabb.z = this.mesh.position.z;
    }
}

class MuscleWaveObstacle {
    constructor(scene) {
        // Onda peristáltica: faixa azul viva ondulada (arte conceitual).
        this.mesh = _makeSprite('muscleWave');
        this.aabb = { x: 0, y: 0, z: 0, hw: 1.5, hh: 0.4, hd: 0.4 };
        // Deslocamento vertical do centro do AABB vs mesh: a onda
        // da Boca usa (borda inferior desenhada = fundo do AABB).
        this._aabbDy = 0;
        this._phase = Math.random() * Math.PI * 2;
        this._biome = null;
        this._baseX = 0;
        // Sombra de aviso na pista (contração maior se aproximando).
        this._shadow = new THREE.Mesh(
            cachedGeo('waveShadow', () => new THREE.CircleGeometry(0.9, 16)),
            new THREE.MeshBasicMaterial({
                color: 0x2A050B, transparent: true, opacity: 0,
                depthWrite: false,
            }),
        );
        this._shadow.rotation.x = -Math.PI / 2;
        this._shadow.visible = false;
        scene.add(this.mesh, this._shadow);
    }
    /** Variante visual atual (waterWave na Boca / peristalticWave
     *  no Esôfago / muscleWave nos demais). */
    get variant() { return this._variant; }
    _applyVariant(biome) {
        // Na Boca, o slot 'muscleWave' vira ONDA DE ÁGUA/SALIVA;
        // no Esôfago, ONDA PERISTÁLTICA muscular desenhada (crista
        // vermelha enraizada na pista — centro do sprite deslocado
        // para a base entrar no chão sem mudar o AABB); nos demais
        // biomas continua a onda azul original.
        const variant = biome === 'boca' ? 'waterWave'
            : biome === 'esofago' ? 'peristalticWave' : 'muscleWave';
        this._variant = variant;
        // Pool reutilizado entre biomas: extensões voltam ao padrão
        // de cada variante (a Boca usa hh maior, ver abaixo).
        this.aabb.hh = 0.4;
        this._aabbDy = 0;
        if (variant === 'peristalticWave') {
            this.mesh.material.map = getEsofagoSceneTexture('peristalticWave');
            // Escala/centro dinâmicos no update: base sempre
            // enraizada no chão e crista seguindo o AABB.
            this.mesh.center.set(0.5, 0.94);
            this.mesh.scale.set(3.9, 1.7, 1);
            this.mesh.material.alphaTest = 0.02;
            this.mesh.material.opacity = 1;
        } else {
            const def = getObstacleDef(variant);
            this.mesh.material.map = getObstacleTexture(variant);
            this.mesh.center.set(0.5, 0.5);
            this.mesh.scale.set(def.spriteW, def.spriteH, 1);
            this.mesh.material.alphaTest = 0.5;
            this.mesh.material.opacity = 1;
            if (variant === 'waterWave') {
                // ONDA DE SALIVA DA BOCA = ABAIXAR (2026-12-20).
                // Antes ela balançava por FRAME (±0,5 m em degraus,
                // fase aleatória): a altura na chegada dependia do
                // FPS, no ponto baixo deslizar passava com 0,05 m e
                // no alto dava para passar em pé — a ação certa
                // mudava com a fase do balanço. Agora é uma cortina
                // de saliva pendurada com vão livre legível, nos
                // moldes da dobra do Esôfago: borda inferior
                // desenhada = fundo do AABB a 0,79 m na chegada
                // (margem deslizando de 0,24 m), topo a 2,00 m
                // (pular para dentro dela continua morrendo; em pé
                // também). O sprite (linhas ocupadas 4–14 de 16,
                // escala 1,76) põe a borda inferior 0,77 m abaixo
                // do centro do mesh e o topo 0,44 m acima: centro
                // do AABB 0,165 m abaixo do centro do mesh.
                this.aabb.hh = 0.605;
                this._aabbDy = -0.165;
                // alphaTest baixo: desvanece ao passar o jogador
                // sem virar cortina no plano da câmera.
                this.mesh.material.alphaTest = 0.02;
            }
        }
        // Sombra/corredor no chão: onda do Esôfago (larga e
        // quente = pular) e onda da Boca (faixa clara = corredor
        // de passagem por baixo, como a dobra).
        this._shadow.visible = variant === 'peristalticWave'
            || variant === 'waterWave';
    }
    activate(pos, ctx = {}) {
        this._biome = ctx.biome ?? null;
        this._baseX = pos.x;
        this._applyVariant(this._biome);
        this.mesh.position.copy(pos);
        this._groundY = pos.y - 0.6; // elevação da pista no spawn
        this.mesh.position.y = this._groundY
            + (this._variant === 'waterWave' ? 1.79 : 1.5);
        this.mesh.visible = true;
        this.mesh.material.color.setHex(0xffffff);
        this._sync();
    }
    deactivate() {
        this.mesh.visible = false;
        this._shadow.visible = false;
    }
    update(ctx = {}) {
        // Transição de fase: variante acompanha o bioma atual.
        if (ctx.biome && ctx.biome !== this._biome) {
            this._biome = ctx.biome;
            this._applyVariant(this._biome);
        }
        if (this._variant === 'peristalticWave') {
            // LEGIBILIDADE/JUSTIÇA (2026-12-17): o balanço aleatório
            // antigo punha o topo do AABB entre 1,4 e 2,4 m — com o
            // ápice do pulo a 2,38 m, pular a onda era impossível
            // metade do tempo, sem aviso. Agora a crista BAIXA de
            // forma determinística na aproximação (alta e larga de
            // longe, baixa e pulável a partir de 8 m): o baixar da
            // crista clara É o aviso de "pula". Extensões do AABB
            // intactas; só a fase do balanço virou leitura.
            const dist = this.mesh.position.z - (ctx.playerZ ?? this.mesh.position.z - 30);
            const warn = Math.max(0, Math.min(1, 1 - dist / 28));
            const bob = Math.max(-1, Math.min(1, (dist - 18) / 10)) * 0.5;
            this.mesh.position.y = this._groundY + 1.5 + bob;
            // Visual: base enraizada (-0,20) e crista desenhada a
            // 1,90+bob — o próprio topo do AABB (2026-12-20: antes
            // a crista desenhava a 1,80+bob e sobravam 0,10 m de
            // colisão invisível acima dela). Silhueta baixa e
            // larga, nunca parede nem pendurada.
            const vh = 2.1 + bob;
            this.mesh.center.set(0.5, (1.7 + bob) / vh);
            this.mesh.scale.set(3.9 * (1 + warn * 0.06), vh, 1);
            // Sombra LARGA e quente no chão (oposta à faixa clara
            // estreita da dobra): barreira no chão = pular.
            this._shadow.position.set(this._baseX, this._groundY + 0.05, this.mesh.position.z);
            this._shadow.rotation.x = _floorPitch(this.mesh.position.z);
            this._shadow.scale.set(1.7 + warn * 1.7, 0.60 + warn * 0.55, 1);
            this._shadow.material.color.setHex(0x4A1503);
            const fade = _cameraFade(dist);
            this.mesh.material.opacity = fade;
            this.mesh.visible = fade > 0.01;
            this._shadow.material.opacity = (0.24 + warn * 0.48) * fade;
            // Crista pisca quente quando já está baixa/pulável.
            const ready = dist < 14 && dist > 0;
            const flash = ready && Math.floor((ctx.time ?? 0) * 6) % 2 === 0;
            this.mesh.material.color.setHex(flash ? 0xFFF0D0 : 0xffffff);
        } else if (this._variant === 'waterWave') {
            // DETERMINÍSTICO POR DISTÂNCIA (2026-12-20): a cortina
            // de saliva desce de longe (fundo a 1,02 m) e assenta
            // com o fundo a 0,79 m a partir de 10 m do jogador —
            // mesma altura na chegada em qualquer FPS, velocidade
            // ou fase de balanço (não há mais balanço por frame).
            // O baixar é o aviso; o vão final é o da dobra do
            // Esôfago: deslizar passa com 0,24 m, em pé e pulando
            // para dentro colide. Desviar de faixa também passa
            // (hw 1,5 + 0,4 do jogador < 2,0 entre faixas).
            const dist = this.mesh.position.z
                - (ctx.playerZ ?? this.mesh.position.z - 30);
            const tRaw = Math.max(0, Math.min(1, (18 - dist) / 8));
            const t = tRaw * tRaw * (3 - 2 * tRaw);
            const bottom = 1.02 - 0.23 * t;
            this.mesh.position.y = this._groundY + bottom + 0.77;
            this.mesh.position.x = this._baseX;
            // Faixa clara no chão = corredor por baixo (mesmo
            // sinal da dobra; a onda de pular usa sombra quente).
            const warn = Math.max(0, Math.min(1, 1 - dist / 26));
            this._shadow.position.set(
                this._baseX, this._groundY + 0.05, this.mesh.position.z);
            this._shadow.scale.set(1.55 + warn * 0.35, 0.55 + warn * 0.4, 1);
            this._shadow.material.color.setHex(0xBFF3FF);
            const fade = _cameraFade(dist);
            this.mesh.material.opacity = fade;
            this.mesh.visible = fade > 0.01;
            this._shadow.material.opacity = (0.14 + warn * 0.30) * fade;
            // Espuma pisca clara quando a cortina já assentou
            // (dist < 10 m): vão final legível antes da ação.
            const ready = dist < 10 && dist > 0;
            const flash = ready && Math.floor((ctx.time ?? 0) * 6) % 2 === 0;
            this.mesh.material.color.setHex(flash ? 0xE8FAFF : 0xffffff);
        } else {
            // Variante genérica (sem chunk atual): balanço em
            // degraus (retrô), 5 posições, não seno suave.
            this._phase += 0.025;
            this.mesh.position.y = this._groundY + 1.5 + (Math.round(Math.sin(this._phase) * 4) / 4) * 0.5;
        }
        this._sync();
    }
    _sync() {
        this.aabb.x = this.mesh.position.x;
        this.aabb.y = this.mesh.position.y + this._aabbDy;
        this.aabb.z = this.mesh.position.z;
    }
}

class AcidJetObstacle {
    // GÊISER DE ÁCIDO (Estômago, único bioma com acidJet): monte de
    // bolhas cresce como AVISO (~1,1 s), depois a coluna de ácido
    // eruptiona por ~0,9 s. AABB original (hw .35, hh .9) só está
    // ativo durante a erupção — no aviso/repouso dá para passar.
    // Leitura: monte borbulhando = vai eruptir nesta faixa.
    constructor(scene) {
        this.mesh = new THREE.Group();
        const columnGeo = cachedGeo('geyserColumn', () => {
            const g = new THREE.CylinderGeometry(0.34, 0.5, 1, 12, 1, true);
            g.translate(0, 0.5, 0);
            return g;
        });
        this._column = new THREE.Mesh(columnGeo, new THREE.MeshBasicMaterial({
            map: getEstomagoSceneTexture('geyser'),
            fog: false, side: THREE.DoubleSide,
            transparent: true, opacity: 0.96,
        }));
        this._mound = new THREE.Mesh(
            cachedGeo('geyserMound', () => new THREE.SphereGeometry(0.55, 12, 8)),
            new THREE.MeshBasicMaterial({
                map: getEstomagoSceneTexture('acid'), fog: false,
            }),
        );
        this._ring = new THREE.Mesh(
            cachedGeo('geyserRing', () => new THREE.CircleGeometry(0.8, 16)),
            new THREE.MeshBasicMaterial({
                color: 0xFFF3B0, transparent: true, opacity: 0.5,
                depthWrite: false, fog: false,
            }),
        );
        this._ring.rotation.x = -Math.PI / 2;
        this.mesh.add(this._column, this._mound, this._ring);
        this.mesh.visible = false;
        this.aabb = { x: 0, y: 0, z: 0, hw: 0.35, hh: 0.9, hd: 0.35 };
        this.variant = 'acidGeyser';
        scene.add(this.mesh);
    }
    activate(pos) {
        this.mesh.position.copy(pos);
        this._groundY = pos.y - 0.6;
        this.mesh.position.y = this._groundY;
        this.mesh.visible = true;
        this._erupting = false;
        this._sync();
    }
    deactivate() { this.mesh.visible = false; }
    update(ctx = {}) {
        // Ciclo determinístico por posição: aviso → erupção → repouso.
        const cycle = ((ctx.time ?? 0) + this.mesh.position.z * 0.61) % 3.4;
        const warn = cycle < 1.1 ? cycle / 1.1 : 0;
        let height = 0.02;
        this._erupting = false;
        if (cycle >= 1.1 && cycle < 2.0) {
            const p = (cycle - 1.1) / 0.9;
            height = 3.7 * Math.min(1, p / 0.18)
                * (1 - Math.max(0, (p - 0.75) / 0.25) * 0.85);
            this._erupting = height > 1.6;
        } else if (cycle >= 2.0 && cycle < 2.4) {
            height = 0.55 * (1 - (cycle - 2.0) / 0.4);
        }
        // Coluna nasce no ácido (abaixo das plataformas).
        this._column.position.y = -1.55;
        this._column.scale.set(1, Math.max(0.02, height), 1);
        this._column.visible = height > 0.05;
        // Monte de aviso borbulhando na superfície/plataforma.
        const moundS = 0.45 + warn * 0.85
            + Math.sin((ctx.time ?? 0) * 10 + this.mesh.position.z) * 0.06 * warn;
        this._mound.position.y = 0.12;
        this._mound.scale.set(moundS, moundS * 0.42, moundS);
        this._mound.visible = cycle < 1.1 || cycle >= 2.4;
        this._ring.position.y = 0.06;
        const ringS = 0.5 + warn * 0.9;
        this._ring.scale.set(ringS, ringS, 1);
        this._ring.material.opacity = cycle < 1.1 ? 0.25 + warn * 0.45 : 0.12;
        this._sync();
    }
    _sync() {
        this.aabb.x = this.mesh.position.x;
        // Sem erupção, AABB fora do caminho (aviso não mata).
        this.aabb.y = this._groundY + (this._erupting ? 1.0 : -4);
        this.aabb.z = this.mesh.position.z;
    }
}

class FoodDebrisObstacle {
    // Estômago: DETRITO CAINDO com sombra crescente na plataforma
    // (aviso de onde vai bater) — desvia de faixa ou pula. Nos
    // outros biomas, o pedaço girando original. AABB igual.
    constructor(scene) {
        this.mesh = _makeSprite('foodDebris');
        this.aabb = { x: 0, y: 0, z: 0, hw: 0.4, hh: 0.4, hd: 0.4 };
        this._biome = null;
        this._shadow = new THREE.Mesh(
            cachedGeo('debrisShadow', () => new THREE.CircleGeometry(0.5, 14)),
            new THREE.MeshBasicMaterial({
                color: 0x2A050B, transparent: true, opacity: 0,
                depthWrite: false, fog: false,
            }),
        );
        this._shadow.rotation.x = -Math.PI / 2;
        this._shadow.visible = false;
        scene.add(this.mesh, this._shadow);
    }
    get variant() { return this._biome === 'estomago' ? 'fallingDebris' : 'foodDebris'; }
    activate(pos, ctx = {}) {
        this._biome = ctx.biome ?? null;
        this.mesh.position.copy(pos);
        this._groundY = pos.y - 0.6;
        this.mesh.position.y = this._groundY + 0.5;
        this.mesh.visible = true;
        this._applyVariant();
        this._sync();
    }
    _applyVariant() {
        if (this._biome === 'estomago') {
            const v = Math.abs(Math.round(this.mesh.position.z)) % 2;
            this.mesh.material.map = getEstomagoSceneTexture(`debris${v}`);
            this.mesh.scale.set(1.05, 0.92, 1);
            this._shadow.visible = true;
        } else {
            const def = getObstacleDef('foodDebris');
            this.mesh.material.map = getObstacleTexture('foodDebris');
            this.mesh.scale.set(def.spriteW, def.spriteH, 1);
            this._shadow.visible = false;
        }
        this.mesh.material.rotation = 0;
    }
    deactivate() {
        this.mesh.visible = false;
        this._shadow.visible = false;
    }
    update(ctx = {}) {
        if (ctx.biome && ctx.biome !== this._biome) {
            this._biome = ctx.biome;
            this._applyVariant();
        }
        if (this._biome === 'estomago') {
            // Ciclo: cai (0–1,15 s), pousado (1,15–2,2 s), some e
            // recomeça. Sombra cresce conforme aproxima do pouso.
            const cycle = ((ctx.time ?? 0) + this.mesh.position.z * 0.47) % 2.8;
            let y;
            let shadowP;
            if (cycle < 1.15) {
                const p = cycle / 1.15;
                y = 4.3 - p * p * 3.75;
                shadowP = p;
            } else if (cycle < 2.2) {
                y = 0.55;
                shadowP = 1;
            } else {
                y = 4.3;
                shadowP = 0;
            }
            this.mesh.position.y = this._groundY + y;
            this.mesh.material.rotation = Math.sin((ctx.time ?? 0) * 3
                + this.mesh.position.z) * 0.18;
            // Sombra sobre a plataforma sob o detrito (ou no ácido).
            const laneX = this.mesh.position.x
                - trackCenterX(this.mesh.position.z);
            const support = ctx.estomago?.supportAt(
                laneX, this.mesh.position.z);
            const shadowY = support?.supported
                ? support.top + 0.04 : -1.46;
            this._shadow.position.set(
                this.mesh.position.x, this._groundY + shadowY,
                this.mesh.position.z);
            const ss = 0.35 + shadowP * 0.85;
            this._shadow.scale.set(ss, ss, 1);
            this._shadow.material.opacity = 0.12 + shadowP * 0.42;
        } else {
            this._spinTick = (this._spinTick ?? 0) + 1;
            if (this._spinTick >= 4) {
                this._spinTick = 0;
                this.mesh.material.rotation += Math.PI / 6;
            }
            this.mesh.position.y = this._groundY + 0.5;
        }
        this._sync();
    }
    _sync() {
        this.aabb.x = this.mesh.position.x;
        this.aabb.y = this.mesh.position.y;
        this.aabb.z = this.mesh.position.z;
    }
}

class VillusObstacle {
    constructor(scene) {
        this.mesh = _makeSprite('villus');
        this.aabb = { x: 0, y: 0, z: 0, hw: 0.2, hh: 0.8, hd: 0.2 };
        this._phase = Math.random() * Math.PI * 2;
        scene.add(this.mesh);
    }
    activate(pos) {
        this.mesh.position.copy(pos);
        this._groundY = pos.y - 0.6; // elevação da pista no spawn
        this.mesh.position.y = this._groundY + 1.0;
        this.mesh.visible = true;
        this._sync();
    }
    deactivate() { this.mesh.visible = false; }
    update() {
        this._phase += 0.02;
        // Balanço em degraus (retrô): 5 posições.
        this.mesh.material.rotation = (Math.round(Math.sin(this._phase) * 4) / 4) * 0.15;
        this._sync();
    }
    _sync() {
        this.aabb.x = this.mesh.position.x;
        this.aabb.y = this.mesh.position.y;
        this.aabb.z = this.mesh.position.z;
    }
}

class TongueObstacle {
    // Slot 'tongue' dos chunks da Boca (laje larga e BAIXA, 0,6 de
    // altura — pula por cima). REFINAMENTO DA BOCA (2026-12-12): o
    // caminho já É a língua, então o slot vira obstáculo temático
    // baixo, alternando por posição entre RESTO DE COMIDA, MONTINHO
    // DE AÇÚCAR e POÇA DE SALIVA — mesmo AABB (hw .8, hh .3), mesma
    // altura, mesmos chunks. Só o visual muda.
    constructor(scene) {
        this.mesh = _makeSprite('tongue');
        this.aabb = { x: 0, y: 0, z: 0, hw: 0.8, hh: 0.3, hd: 0.45 };
        // Centro do AABB fica a 0,30 m do chão (topo a 0,60 m) em
        // todas as variantes; o mesh sobe/desce por variante para
        // o topo DESENHADO ser esse topo (ver _applyVariant).
        this._aabbDy = 0;
        this._variant = 'tongue';
        this._phase = Math.random() * Math.PI * 2;
        scene.add(this.mesh);
    }
    /** Variante visual atual (foodPile/sugarPile/salivaPuddle). */
    get variant() { return this._variant; }
    _applyVariant(pos = this.mesh.position) {
        // Boca: resto de comida / açúcar / poça de saliva. Esôfago:
        // resto de comida / poça de MUCO (mesma poça, tingida de
        // rosa — nada azul de saliva da Boca vazando na transição).
        // Demais biomas: laje original.
        const bocaVariants = ['foodPile', 'sugarPile', 'salivaPuddle'];
        const esoVariants = ['foodPile', 'salivaPuddle'];
        const pick = arr => arr[Math.abs(Math.round(pos.z / 7)
            + Math.round(pos.x)) % arr.length];
        this._variant = this._biome === 'boca' ? pick(bocaVariants)
            : this._biome === 'esofago' ? pick(esoVariants) : 'tongue';
        const def = getObstacleDef(this._variant);
        this.mesh.material.map = getObstacleTexture(this._variant);
        this._baseScale = { x: def.spriteW, y: def.spriteH };
        this.mesh.scale.set(def.spriteW, def.spriteH, 1);
        // ALINHAMENTO VISUAL=COLISÃO (2026-12-20): spriteH/centerY
        // de cada variante põem o corpo desenhado entre 0 e
        // 0,60 m — antes a poça de saliva desenhava o corpo até
        // 0,21 m com colisão até 0,60 m (0,39 m invisíveis; a
        // gota separada mascarava), a comida até 0,50 m (0,10 m
        // invisíveis) e o açúcar até 0,66 m (visual acima da
        // colisão). O AABB não muda: centro a 0,30 m, topo a
        // 0,60 m — pular continua folgado e correr por cima
        // continua morrendo.
        this._aabbDy = 0.3 - def.centerY;
        if (this._groundY !== undefined) {
            this.mesh.position.y = this._groundY + def.centerY;
        }
        this.mesh.material.rotation = 0;
        this.mesh.material.color.setHex(
            this._biome === 'esofago' && this._variant === 'salivaPuddle'
                ? 0xE8A8CC : 0xffffff);
    }
    activate(pos, ctx = {}) {
        this._biome = ctx.biome ?? null;
        this.mesh.position.copy(pos);
        this._groundY = pos.y - 0.6; // elevação da pista no spawn
        this._applyVariant(pos);
        this.mesh.visible = true;
        this._sync();
    }
    deactivate() { this.mesh.visible = false; }
    update(ctx = {}) {
        if (ctx.biome && ctx.biome !== this._biome) {
            this._biome = ctx.biome;
            this._applyVariant();
        }
        // Vida própria sem mexer no AABB: a poça de saliva/muco
        // pulsa, o açúcar cintila (tint), a comida balança de leve.
        this._phase += (ctx.dt ?? 1 / 60) * 3;
        const step = Math.round(Math.sin(this._phase) * 4) / 4;
        if (this._variant === 'salivaPuddle') {
            this.mesh.scale.set(this._baseScale.x * (1 + step * 0.05), this._baseScale.y, 1);
        } else if (this._variant === 'sugarPile') {
            if (this._biome === 'boca') this.mesh.material.color.setHex(step > 0.5 ? 0xFFF6D8 : 0xffffff);
        } else if (this._variant === 'foodPile') {
            this.mesh.material.rotation = step * 0.04;
        }
        this._sync();
    }
    _sync() {
        this.aabb.x = this.mesh.position.x;
        this.aabb.y = this.mesh.position.y + this._aabbDy;
        this.aabb.z = this.mesh.position.z;
    }
}

class BacteriaCluster {
    constructor(scene) {
        // Bactéria verde com espinhos e olhos (sprite pixel).
        this.mesh = _makeSprite('bacteria');
        this.aabb = { x: 0, y: 0, z: 0, hw: 0.5, hh: 0.5, hd: 0.5 };
        scene.add(this.mesh);
    }
    activate(pos) {
        this.mesh.position.copy(pos);
        this._groundY = pos.y - 0.6; // elevação da pista no spawn
        this.mesh.position.y = this._groundY + 0.6;
        this.mesh.visible = true;
        this._sync();
    }
    deactivate() { this.mesh.visible = false; }
    update() {
        // Giro em passos de 22,5° (retrô) — rotação do sprite no plano.
        this._spinTick = (this._spinTick ?? 0) + 1;
        if (this._spinTick >= 5) {
            this._spinTick = 0;
            this.mesh.material.rotation += Math.PI / 8;
        }
        this._sync();
    }
    _sync() {
        this.aabb.x = this.mesh.position.x;
        this.aabb.y = this.mesh.position.y;
        this.aabb.z = this.mesh.position.z;
    }
}

class GasBurst {
    constructor(scene) {
        // Gás verde-claro (nuvem pixel baixa e larga).
        // MARGEM DO PULO (ajuste 2026-12-30, pedido do Gilmar:
        // "a folga do pulo do gás está apertada demais, quero
        // mais margem"): a nuvem desceu e encurtou — AABB de
        // 0,44 m a 1,20 m (antes 0,50–1,50 m) e profundidade
        // 0,70 m (antes 1,0 m). Desenho desceu junto (sprite
        // em obstacles.js põe o corpo opaco entre os mesmos
        // 0,46 m e 1,28 m): topo/fundo desenhados são os da
        // colisão. Leitura continua PULAR; deslizar (topo do
        // grão a 0,85 m) e ficar em pé continuam morrendo no
        // fundo a 0,44 m. O pulo (ápice do fundo do grão a
        // ~1,88 m) ganha folga de verdade e janela de
        // decolagem larga a 21–24 m/s — números na suíte.
        this.mesh = _makeSprite('gasBurst');
        this._baseScale = { x: this.mesh.scale.x, y: this.mesh.scale.y };
        this.aabb = { x: 0, y: 0, z: 0, hw: 0.5, hh: 0.38, hd: 0.35 };
        scene.add(this.mesh);
    }
    activate(pos) {
        this.mesh.position.copy(pos);
        this._groundY = pos.y - 0.6; // elevação da pista no spawn
        // Centro do sprite a 0,79375 m (corpo opaco 0,44–1,20 m);
        // centro do AABB a 0,82 m — ver _sync.
        this.mesh.position.y = this._groundY + 0.79375;
        this.mesh.scale.set(this._baseScale.x, this._baseScale.y, 1);
        this.mesh.visible = true;
        this._sync();
    }
    deactivate() { this.mesh.visible = false; }
    update(ctx = {}) {
        // Pulso em degraus (retrô) SÓ na largura, por distância
        // até o jogador (determinístico na chegada, nunca por
        // frame): a altura desenhada nunca passa do topo da
        // colisão — antes o pulso vertical levava o desenho a
        // 1,66 m com colisão até 1,50 m.
        const dist = this.mesh.position.z
            - (ctx.playerZ ?? this.mesh.position.z - 30);
        const s = 1 + (Math.round(Math.sin(dist * 0.55) * 4) / 4) * 0.12;
        this.mesh.scale.set(this._baseScale.x * s, this._baseScale.y, 1);
        this._sync();
    }
    _sync() {
        this.aabb.x = this.mesh.position.x;
        this.aabb.y = this._groundY + 0.82;
        this.aabb.z = this.mesh.position.z;
    }
}

// ─── Obstáculos novos da arte conceitual ────────────────────────

class WallObstacle {
    // Parede alta (2,4 m) que ocupa uma pista: NÃO dá para pular por
    // cima (o pulo chega a ~1,9 m de altura livre) — só desviando.
    // No Esôfago vira PAREDE DE TECIDO (contração que fecha a
    // faixa), enraizada na pista; mesmo AABB.
    constructor(scene) {
        this.mesh = _makeSprite('wall');
        this.aabb = { x: 0, y: 0, z: 0, hw: 0.8, hh: 1.2, hd: 0.25 };
        this._biome = null;
        this._baseX = 0;
        this._shadow = new THREE.Mesh(
            cachedGeo('wallShadow', () => new THREE.CircleGeometry(0.9, 16)),
            new THREE.MeshBasicMaterial({
                color: 0x1D0210, transparent: true, opacity: 0,
                depthWrite: false,
            }),
        );
        this._shadow.rotation.x = -Math.PI / 2;
        this._shadow.visible = false;
        scene.add(this.mesh, this._shadow);
    }
    get variant() { return this._variant; }
    _applyVariant(biome) {
        this._variant = biome === 'esofago' ? 'tissueWall' : 'wall';
        if (this._variant === 'tissueWall') {
            this.mesh.material.map = getEsofagoSceneTexture('tissueWall');
            this.mesh.center.set(0.5, 0.5);
            this.mesh.scale.set(2.2, 2.9, 1);
            this.mesh.material.alphaTest = 0.02;
            this.mesh.material.opacity = 1;
        } else {
            const def = getObstacleDef('wall');
            this.mesh.material.map = getObstacleTexture('wall');
            this.mesh.center.set(0.5, 0.5);
            this.mesh.scale.set(def.spriteW, def.spriteH, 1);
            this.mesh.material.alphaTest = 0.5;
            this.mesh.material.opacity = 1;
        }
        this._shadow.visible = this._variant === 'tissueWall';
    }
    activate(pos, ctx = {}) {
        this._biome = ctx.biome ?? null;
        this._baseX = pos.x;
        this._applyVariant(this._biome);
        this.mesh.position.copy(pos);
        this._groundY = pos.y - 0.6; // elevação da pista no spawn
        this.mesh.position.y = this._groundY + 1.2;
        this.mesh.visible = true;
        this._sync();
    }
    deactivate() {
        this.mesh.visible = false;
        this._shadow.visible = false;
    }
    update(ctx = {}) {
        if (ctx.biome && ctx.biome !== this._biome) {
            this._biome = ctx.biome;
            this._applyVariant(this._biome);
        }
        if (this._variant === 'tissueWall') {
            const dist = this.mesh.position.z
                - (ctx.playerZ ?? this.mesh.position.z - 30);
            const warn = Math.max(0, Math.min(1, 1 - dist / 26));
            // Aviso da parede: alarga (fecha a faixa) e sombra
            // escura larga — sem crista clara nem faixa de passagem.
            this.mesh.scale.set(2.2 * (1 + warn * 0.10), 2.9, 1);
            this._shadow.position.set(this._baseX, this._groundY + 0.05, this.mesh.position.z);
            this._shadow.rotation.x = _floorPitch(this.mesh.position.z);
            this._shadow.scale.set(1.15 + warn * 0.85, 0.75 + warn * 0.55, 1);
            const fade = _cameraFade(dist);
            this.mesh.material.opacity = fade;
            this.mesh.visible = fade > 0.01;
            this._shadow.material.opacity = (0.14 + warn * 0.36) * fade;
        }
        this._sync();
    }
    _sync() {
        this.aabb.x = this.mesh.position.x;
        this.aabb.y = this._groundY + 1.2;
        this.aabb.z = this.mesh.position.z;
    }
}

class BarrierObstacle {
    // Barreira BAIXA (0,7 m): pula por cima ou desvia. No Estômago
    // vira PILHA DE DETRITOS com ácido escorrendo; mesmo AABB.
    constructor(scene) {
        this.mesh = _makeSprite('barrier');
        this.aabb = { x: 0, y: 0, z: 0, hw: 0.8, hh: 0.35, hd: 0.3 };
        this._biome = null;
        scene.add(this.mesh);
    }
    get variant() { return this._biome === 'estomago' ? 'debrisPile' : 'barrier'; }
    activate(pos, ctx = {}) {
        this._biome = ctx.biome ?? null;
        this.mesh.position.copy(pos);
        this._groundY = pos.y - 0.6;
        this.mesh.position.y = this._groundY + 0.35;
        this.mesh.visible = true;
        this._applyVariant();
        this._sync();
    }
    _applyVariant() {
        if (this._biome === 'estomago') {
            this.mesh.material.map = getEstomagoSceneTexture('debrisPile');
            this.mesh.scale.set(2.0, 1.0, 1);
        } else {
            const def = getObstacleDef('barrier');
            this.mesh.material.map = getObstacleTexture('barrier');
            this.mesh.scale.set(def.spriteW, def.spriteH, 1);
        }
    }
    deactivate() { this.mesh.visible = false; }
    update(ctx = {}) {
        if (ctx.biome && ctx.biome !== this._biome) {
            this._biome = ctx.biome;
            this._applyVariant();
        }
        this._sync();
    }
    _sync() {
        this.aabb.x = this.mesh.position.x;
        this.aabb.y = this._groundY + 0.35;
        this.aabb.z = this.mesh.position.z;
    }
}

// Generic fallback
class GenericObstacle {
    // Fallback (não deve aparecer nos chunks): pedra pixel, não caixa.
    constructor(scene) {
        this.mesh = _makeSprite('generic');
        this.aabb = { x: 0, y: 0, z: 0, hw: 0.35, hh: 0.5, hd: 0.35 };
        scene.add(this.mesh);
    }
    activate(pos) {
        this.mesh.position.copy(pos);
        this._groundY = pos.y - 0.6; // elevação da pista no spawn
        this.mesh.position.y = this._groundY + 0.6;
        this.mesh.visible = true;
        this._sync();
    }
    deactivate() { this.mesh.visible = false; }
    _sync() {
        this.aabb.x = this.mesh.position.x;
        this.aabb.y = this.mesh.position.y;
        this.aabb.z = this.mesh.position.z;
    }
}

// ─── Factory ─────────────────────────────────────────────────
// Todos os tipos usados nos chunks existem aqui — nada cai no
// GenericObstacle por acidente: bacteria e gasBurst têm classes
// próprias (BacteriaCluster e GasBurst), assim como 'tongue'.
const OBSTACLE_MAP = {
    tooth: ToothObstacle,
    tongue: TongueObstacle,
    muscleWave: MuscleWaveObstacle,
    acidJet: AcidJetObstacle,
    foodDebris: FoodDebrisObstacle,
    villus: VillusObstacle,
    bacteria: BacteriaCluster,
    gasBurst: GasBurst,
    wall: WallObstacle,
    barrier: BarrierObstacle,
    generic: GenericObstacle,
};

/**
 * Create an obstacle of the given type attached to scene.
 * The object starts deactivated (invisible).
 */
export function createObstacle(scene, type = 'generic') {
    const Cls = OBSTACLE_MAP[type] ?? GenericObstacle;
    return new Cls(scene);
}
