/**
 * An invented town for the steps about the surroundings: what the maps would have given around the villa of the examples, so that no
 * service is asked. All in metres, east and north of the middle of the maps. The ground rises by 1 m every 20 m to the north, and is
 * 30 m above the sea in the middle.
 */
export const TOWN = {
  id: 'bourg',
  /** Rectangles from their south-west corner: west, south, width and depth. */
  neighbours: {
    /** Its height is measured. */
    atelier: { box: [13, -4, 10, 8], height: 6.5 },
    /** Only its storeys are known. */
    maison: { box: [-27, -5, 9, 10], storeys: 2 },
    /** With the real faces of its roof: walls of 5 m, and a ridge at 8 m from west to east. */
    halle: { box: [-6, 16, 12, 8], height: 8, eaves: 5 },
  },
  trees: { tilleul: { at: [11, 10], height: 9 }, erable: { at: [-14, 12] } },
} as const

/** The file of these maps, as the app keeps it beside a project. `tests/around-check.test.ts` reads it again. */
export const TOWN_FILE =
  'H4sIAAAAAAAAA+3Sv08TYRzH8aMFggmBSGTQqfkuLA/9aQFvcDCMEBIdDcNxfWgvXu+a53mOhpAmbDiY6OhG4qSTf4JEFzf5D3B0c3XUa/ngEY2rDJ/30t6Te77P6659OXsk+6npB078hpKoI77spZnpipJQJ85o8Y8kDlzkso4Wv12vbrSVxGnSvVy5X221R0pM0IkyK36rXlcSpnGsQ6fzac16c3213litN0SJTTMTaiv+06PJWanti5JudJAvyqNPb1zU14mz+fFGdyL3a/Xju0qsbSVME2eivczpzNhKZ2VnoJMnzmjttoOBKImj5Jn40nNuYP1abTgcVtOBTuz4ln4wqKamWwvTwaGJuj033hDqJNTiy87m3pYoyc+L0mSCXlttNFcba9W6jNQlth8MnDa91CQF82MdR3q/6N2+uq2iXcVqW8Fj/4H8PbEapv1a4CZPmCOKvq3JN1tJswNt3HjSNSze8GhXSS+wmyYYXr4bK/5+EFutxEyg/pEYHYQ98VutuhLr9ED8tpIgNKm14jdarZGSREfdXv5HKPxWgcsnGFHS0+NX6K9V2/mE1OhDK36SxbGSLOloM7kovLjIjh8JGye3Xu1s/n1bL4hjXdi18c/DdpXkT1wAuyiOdRYXJjy4mq1NsHdt+GTG6MWydwNq/m+AR0QhIhARiAhEBCICEYGIQEQgIhARiAhEBCICEYGIQEQgIhARiAhEBCICEYGIQEQgIhARiAhEBCICEYGIQEQgIhARiAhEBCICEYGIQEQgIhARiAhEBCICEYGIQEQgIhARiAhEBCICEYGIQEQgIhARiAhEBCICEYGIQESgG4GY8qbf3jmdPV/0vLP5L4vjhQ8PTxaeL3je+eLJwnjhW+X17a9L+R0XS97S+1vHd3+s59fe2bx3kX+ezh7P5AvT015pbqo8U5qdnimVSuXyzNzne9+XT1Zelb2f1MYrrZVIAAA='
