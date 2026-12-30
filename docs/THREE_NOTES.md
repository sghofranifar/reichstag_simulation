# Notes on three.js 0.188.0 and the test scene

The version is pinned in `tools/libs/package.json` (exactly 0.188.0) and packed into `lib/three.js`. The site never loads it from another server.

## What matters for us in r187 and r188

Source: [Migration Guide](https://github.com/mrdoob/three.js/wiki/Migration-Guide), the source code of 0.188.0 and the official WebGPU examples of the tag r188.

- `GPUTimer` is new. `trackTimestamp` and `resolveTimestampsAsync()` no longer work. The timer returns `null` where the browser does not allow GPU timing.
- `HemisphereLight` and `AmbientLight` now also add reflections. Together with an environment picture this makes surfaces too bright, so the test scene uses only the environment picture.
- Surroundings for reflections (`PMREMGenerator`) are stored as cubes since r187. Materials look slightly different from older versions.
- `PCFSoftShadowMap` no longer exists in `WebGPURenderer`. `PCFShadowMap` takes 5 samples per pixel, which leaves visible dots in wide soft edges. The test scene therefore has its own TSL filter with 12 samples.
- `LightProbe` no longer lights anything, and many old effects for `WebGLRenderer` were removed. We use none of them.

## How the test scene is built (`test.html`)

- `js/models.js`: shapes of the people and benches, shared with the chamber. `js/test-scene.js`: light, materials, camera move and measuring.
- One bench for 600 people would be more than 300 metres long. The scene therefore shows 12 short rows.
- 600 people in two draw calls. Place, clothes, hair and head movement are worked out in a TSL shader, so the processor does not move single figures.
- The wood grain is painted once by a TSL shader into a picture.
- About 1.05 million triangles, 14 meshes.
- People, colours and seats are invented for the test and show no real election.

## Results

| Device | Graphics | Setting | Pictures per second | 95% below | GPU | CPU |
|---|---|---|---|---|---|---|
| School iPad | to be measured | | | | | |

The build computer has no graphics chip, so its speed says nothing about an iPad.

## The chamber (`js/chamber3d.js`, `js/materials.js`)

- The look of the test scene, now with the real seat plan of `js/seats.js`. Every party has its own benches.
- During a vote everybody raises an arm with a card (tick, cross or dash). Those who vote yes also stand up. The processor sends four numbers per person, the graphics chip moves the arm.
- Two versions of each figure: a detailed one close up and one with fewer triangles from far away.
- The figures show no real people. Hair and age are random. The group of the NSDAP has no women, because the party put up no women as candidates on principle ([bpb](https://www.bpb.de/themen/zeit-kulturgeschichte/frauenwahlrecht/279340/die-auswirkungen-des-frauenwahlrechts-in-der-weimarer-republik/)). For the other parties we have no numbers for each year yet: [Fact missing].
- Trap in r188: several `assign` calls to a TSL variable that starts from `normalGeometry` disappear from the finished shader. The surface directions are therefore worked out in new constants (`n1`, `n2`, `n3`).
