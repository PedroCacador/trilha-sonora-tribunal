# Trilha Sonora do Tribunal

Player de trilha sonora para o Tribunal dos Miseráveis. Roda inteiramente no navegador: as músicas
ficam no IndexedDB do próprio aparelho e o app funciona offline depois da primeira visita (PWA).

## Recursos

- **Cenas**: várias playlists (abertura, depoimento, tensão, veredito...) com troca rápida, sem
  interromper a faixa que está tocando.
- **Transições** entre faixas (crossfade linear, potência constante, curva S, crescendo, fade
  out → in, respiro e corte seco), com duração configurável. Os fades usam a Web Audio API, então
  funcionam com a aba em segundo plano e no iOS.
- **Sem lacunas**: a próxima faixa é pré-carregada nos últimos segundos.
- **Efeitos sonoros**: mini soundboard para disparar sons curtos por cima da trilha.
- **Modo sequencial ou aleatório**, loop de playlist ou de faixa, volume geral, volume por faixa e
  volume dos efeitos.
- **Metadados**: título e artista lidos das tags ID3 e duração de cada faixa.
- **Backup** em ZIP (músicas, efeitos, cenas e ajustes) para exportar e importar.
- **Acessibilidade**: controles por teclado, rótulos para leitores de tela e ícones em SVG.
- **Media Session**: teclas de mídia e tela de bloqueio controlam o player.

## Atalhos

| Tecla  | Ação                             |
| ------ | -------------------------------- |
| Espaço | Tocar / pausar (com fade)        |
| ← / →  | Faixa anterior / próxima         |
| ↑ / ↓  | Volume                           |
| 1–9    | Disparar o efeito correspondente |
| Esc    | Parar os efeitos                 |

## Desenvolvimento

```bash
npm install
npm run dev      # servidor de desenvolvimento
npm test         # testes (Vitest)
npm run lint     # Oxlint
npm run format   # Prettier
npm run build    # tsc + vite build
```

O service worker (`public/sw.js`) só é registrado no build de produção (`npm run preview`).

## Estrutura

- `src/player.ts`: motor de áudio (Web Audio, fades, pré-carga, ordem aleatória).
- `src/playlistLogic.ts`: funções puras (curvas de transição, próxima/anterior faixa, ordem).
- `src/storage.ts`: IndexedDB (faixas, cenas, efeitos e ajustes) e migração do formato antigo.
- `src/backup.ts`, `src/zip.ts`: exportação e importação em ZIP.
- `src/hooks/`: biblioteca, atalhos, Media Session e avisos.
- `src/components/`: interface.
