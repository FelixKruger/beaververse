// Offline navigation bake; the room loads only the resulting small numeric graph.
import { writeFileSync } from 'node:fs';
import { bakeGraph } from '../shared/folk-nav.ts';
const graph = bakeGraph();
writeFileSync('shared/folk-graph.ts', '// Baked from the real town Walk by tools/bake-folk-graph.ts.\nimport type { NavGraph } from \'./folk-nav.ts\';\nexport const FOLK_GRAPH: NavGraph = ' + JSON.stringify(graph) + ';\n');
console.log(graph.points.length, 'nodes,', graph.edges.reduce((n, e) => n + e.length, 0), 'edges');
