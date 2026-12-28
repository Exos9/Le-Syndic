// Le Syndic's lines. Add your own: any number per event.
// The plain fact comes first and the joke after it. The message must still
// make sense with the joke removed, so facts live in `fact` and jokes in `jokes`.

export interface Lines {
  /** Uses {title}, {points} and so on. Left out when the screen already says it. */
  fact?: string;
  jokes: string[];
}

export const SYNDIC = {
  taskDone: {
    fact: "{title}: done, +{points}.",
    jokes: [
      "Le Syndic has recorded this in triplicate.",
      "Le Syndic has stamped it twice, once by accident.",
      "Le Syndic has updated the register. The register is a napkin.",
      "Le Syndic will mention it at the next assemblée générale.",
    ],
  },
  taskDoneUnpriced: {
    fact: "{title}: done. The points arrive once it has a price.",
    jokes: [
      "Le Syndic has opened a file.",
      "Le Syndic has opinions on the amount, but no vote.",
      "Le Syndic is looking for the right form.",
    ],
  },
  today: {
    jokes: [
      "Le Syndic has inspected the building. It is still there.",
      "Le Syndic has counted the floors. Two, as expected.",
      "Le Syndic has sharpened his pencil for the day.",
      "Le Syndic has greeted the bins. They did not reply.",
    ],
  },
  allDone: {
    jokes: [
      "The building stands.",
      "Le Syndic has put the cap back on his pen.",
      "Le Syndic has closed the register with some ceremony.",
    ],
  },
  lists: {
    jokes: [
      "Le Syndic has opinions on every price, but no vote.",
      "Le Syndic has alphabetised these in his head.",
      "Le Syndic would have used a bigger clipboard.",
    ],
  },
} satisfies Record<string, Lines>;

export type SyndicEvent = keyof typeof SYNDIC;
