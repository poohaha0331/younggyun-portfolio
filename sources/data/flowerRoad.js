// Flower road: from the lake (left) to the growth path (right). scripts/flower_road.py paints the same road on the ground.
export default {
    way: [ [ 34, -15 ], [ 48, -15 ], [ 56, -13 ], [ 63, -7 ], [ 71, -3 ], [ 79, -4 ], [ 87, -6 ], [ 96, -6 ] ],
    windmill: [ 68, 13 ],
    sign: [ 53.2, -19 ],
    gate: { x: 91.5, z: -6, radius: 4.2 },                              // the petals start to blow here
    entrance: { x: 41.5, z: -15, rotation: Math.PI },                   // back in the park with the button: in front of the lake
    back: { x: 82, z: -5, rotation: Math.PI - 0.15 },                   // back from the end of the growth path: in the flowers
}
