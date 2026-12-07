# Plano de migração — Indigestible Hero (web): 3D cartoon → PIXEL ART 16-BIT autêntico

Data: 2026-12-07. Direção: imagem de referência do usuário (6 skins pixel art,
12 acessórios, 6 biomas, 10 obstáculos, HUD retrô, telas Game Over/Vitória).

## Estado atual (verificado antes de mexer)

O jogo já passou por 3 reformulações visuais e hoje é uma versão retrô SNES:

- **Personagem:** sprite procedural 48×56 desenhado em canvas
  (`src/player/PixelArt.js`, 361 linhas) com palette swap por skin e
  acessórios desenhados em pixels por cima; render em 270 px ampliado com
  nearest-neighbor, scanlines, HUD/menus em Press Start 2P, música chiptune.
- **Mundo:** ainda 3D orgânico/realista — chão de língua/tecido com
  `MeshPhysicalMaterial` (clearcoat), molares 3D na Boca, milho de costas
  olhando para +Z, partículas, luz quente. É isso que o usuário chamou de
  "pixelização artificial de modelos 3D": o personagem é pixel, o mundo não.
- **Regras intactas e que NÃO mudam:** `GameManager`, `VariableManager`/DDA,
  `ChunkManager`, geração procedural, colisões e hitboxes (AABB), controles,
  `SaveManager`/localStorage, progressão e duração das fases, pontuação e
  moedas. Só o visual muda.

## Componentes de renderização atuais (o que cada um faz hoje)

| Arquivo | Papel hoje |
|---|---|
| `src/player/PixelArt.js` | Desenha o milho pixel a pixel em canvas (rects) + palette swap + acessórios; gera `THREE.CanvasTexture` (NearestFilter) frente/costas |
| `src/player/PlayerController.js` | `THREE.Sprite` do milho; troca textura frente/costas por estado; bob/squash/lean quantizados a 12 fps; morte com giro+fade |
| `src/player/SkinManager.js` | Troca as texturas do sprite (skin + acessório) via `getCornTextures` |
| `src/entities/Biomes.js` | 10 classes de obstáculo 3D (`MeshToonMaterial`/`MeshPhysicalMaterial`) + `createMolarMesh`; cada uma com AABB próprio |
| `src/entities/Coin.js` | Moeda 3D (cilindro + estrelas) girando em 8 passos |
| `src/rendering/SceneManager.js` | Túnel cilíndrico molhado, chão de tecido ondulado com textura manchada, anéis, papilas, partículas, decoração por bioma, luzes, fog |
| `src/rendering/Renderer.js` | Buffer interno 270 px, `pixelRatio 1`, sem AA, sem pós-processamento |
| `src/rendering/ToonMaterial.js` | `MeshToonMaterial` (gradientMap 4 degraus) + `createWetMaterial` (`MeshPhysicalMaterial`) |
| `src/config/GameConfig.js` | 6 personagens (paleta + acessório embutido), 12 acessórios, 6 biomas (cores, duração, obstáculos) |
| `src/ui/HUD.js` | Moedas, distância, pontuação, selo da fase, 6 bolinhas + barra da jornada, descrição da fase |
| `src/ui/MainMenu.js` | Menu + grades de skins/acessórios com emoji; prévia do milho em canvas |
| `src/ui/GameOverScreen.js` | Tela de morte/vitória (mesmo elemento, modo `dead`/`won`) |
| `src/audio/AudioManager.js` | Chiptune procedural (sequenciador 32 passos, 132 BPM) + SFX 8-bit — já retrô, não muda |
| `index.html` / `style.css` | Fonte Press Start 2P via Google Fonts CDN; scanlines + vinheta CRT; painéis com bordas grossas |

## Restrição de arquitetura (push de binários)

A conexão com o GitHub usada para publicar **não aceita arquivos binários**
(o push de um `.woff2` já falhou com "not UTF-8"). Portanto:

- **O jogo em produção NÃO pode depender de arquivos `.png` versionados.**
- Os sprites são **dados de pixel art em TEXTO**: mapas de pixels como arrays
  de strings (1 caractere = 1 pixel) + paletas, em `src/sprites/`.
- As texturas são **geradas em tempo de execução** a partir desses dados
  (canvas + `ImageData` + `NearestFilter`), como o `PixelArt.js` atual já faz.
- `tools/export-sprites.mjs` (Node puro, sem dependências nativas — codificador
  PNG mínimo em JS puro com `node:zlib` + CRC32) exporta os mesmos mapas como
  PNGs com transparência para `public/sprites/{characters,accessories,
  obstacles,biomes,ui}/`. Os PNGs servem para organização dos assets e para
  divulgação/itch.io, mas **o jogo NÃO faz fetch deles em runtime** — e eles
  **não são commitados** (`public/sprites/` entra no `.gitignore`), porque o
  push não aceita binários.

## Plano por etapas

### Etapa 0 — Análise e plano (este arquivo)
Inventário dos componentes atuais + plano. Nenhum código muda aqui.

### Etapa 1 — Dados dos sprites (`src/sprites/`)
- `src/sprites/pixelData.js` — utilitários puros (sem DOM/three): resolver
  paleta, compor mapas, converter mapa → RGBA. Usado pelo jogo e pelo
  exportador, sem duplicar lógica.
- `src/sprites/corn.js` — personagem base 48×56 (frente/costas) como strings
  + paleta por caractere + tiras inferiores dos frames de animação
  (corrida 3 frames, salto, queda, deslize, morte) + overlays (estrelas de
  tontura, olhos X). Base convertida da arte pixel existente (`PixelArt.js`)
  para texto e revisada à mão (contorno, rosto, pés).
- `src/sprites/accessories.js` — 6 acessórios embutidos das skins + 12
  acessórios da loja, cada um como mapa pequeno com posição (frente/costas).
- `src/sprites/obstacles.js` — 10 obstáculos como mapas (dente, língua,
  onda, jato ácido, detrito, vilosidade, bactéria, gás, parede, barreira)
  + moeda (2 frames: face/lado, para o giro) + pedra genérica (fallback).
- `src/sprites/tiles.js` — tile de chão 32×32 e tile de parede 32×32,
  repetíveis, com 1 paleta por bioma (6 biomas). Contorno escuro de 1 px,
  cores vibrantes e contrastantes, estilo da referência.
- `src/sprites/index.js` — fábrica de texturas (`CanvasTexture`,
  `NearestFilter`, cache por combinação) + desenho em canvas 2D para as
  prévias do menu/HUD/game over.
- `src/player/PixelArt.js` vira um shim fino que re-exporta a nova API
  (para não quebrar imports existentes).

### Etapa 2 — Personagem
- `PlayerController` passa a usar as texturas dos mapas (costas em jogo,
  rosto no menu/game over) com **máquina de estados de animação por frames**:
  corrida (3 frames), salto, queda, deslize, morte.
- `SkinManager` troca o conjunto de sprites da skin + acessório equipado
  (combinações skin+acessório continuam funcionando como hoje).
- Hitbox, controles, física, bob/squash quantizados: intactos.

### Etapa 3 — Obstáculos e moedas
- `Biomes.js` e `Coin.js` passam a usar sprites (planos billboard com
  transparência, `NearestFilter`) mantendo as **MESMAS dimensões e
  hitboxes/AABB atuais** (posições `y` de ativação e `hw/hh/hd` inalterados).
- Animações existentes preservadas em passos retrô: balanço da onda,
  giro do detrito/bactéria, pulso do gás, giro da moeda (agora por
  achatamento em X, como sprite 2D clássico).

### Etapa 4 — Biomas
- `SceneManager` usa tiles de pixel por bioma no chão e nas paredes
  (cores e decoração próprias por bioma, sequência e durações intactas),
  com materiais planos (`MeshToonMaterial`) no lugar do molhado
  (`MeshPhysicalMaterial`) — pixel art pede cor plana, não brilho.
- **Mantidos:** chão de língua/tecido (geometria ondulada + sulco central),
  molares da Boca, papilas (marcam as faixas), anéis, partículas,
  decoração por bioma, luzes e fog.

### Etapa 5 — Interface
- HUD (fase atual/próxima, progresso das 6 fases, moedas, distância,
  pontuação, pausa) e telas (menu, seleção de personagens, customização,
  pausa, game over, vitória) com visual pixel art consistente — fonte
  Press Start 2P, bordas grossas, painéis escuros com contorno.
- Prévias de skins/acessórios passam a ser sprites pixel (não emoji);
  logo e ícones do HUD passam a ser sprites do jogo.
- **FORA DO ESCOPO (não criar):** indicador de vida/corações ou barra de
  energia — não existe mecânica de vidas no jogo (morte instantânea).

### Etapa 6 — Verificação
- Build, `dist/` completo (chunks 42/42 e fontes), capturas reais
  (Chromium headless + SwiftShader via CDP, procedimento das etapas
  anteriores: política WebGL + `file://` com `--allow-file-access-from-files`).
- Capturas: MENU, SELEÇÃO DE PERSONAGENS, GAMEPLAY (Boca + ≥1 outro bioma),
  GAME OVER e VITÓRIA. Olhar as capturas e responder: (a) os sprites
  parecem pixel art 16-bit de verdade? (b) personagem, obstáculos e biomas
  estão legíveis e com identidade própria? (c) HUD e telas consistentes e
  retrô? Iterar pelo menos uma vez com base nas capturas.

## Testes reais (obrigatórios, antes de entregar)

- `npm run build` passa sem erro.
- `dist/chunks/` 42/42; preview + curl 200 na página e em 3 chunks;
  42/42 JSONs válidos; nenhum chunk com as 3 pistas bloqueadas.
- Nenhum asset de runtime faltando em `dist/`.
- `node tools/export-sprites.mjs` gera os PNGs com transparência
  (verificar tamanho/formato de alguns).
- Capturas reais revisadas (ver `screenshots/` e `CHANGES.md`).

## Entregável

Cópia apenas dos arquivos alterados/criados (mesma estrutura de pastas) em
`~/workspace/indigestible-hero-web-pixelart/`, com `MIGRATION_PLAN.md`
(este arquivo) e `CHANGES.md` em português, mais as capturas em
`screenshots/`. Sem commit nem push — isso será feito depois pelo agente
principal. A versão mobile não é tocada.
