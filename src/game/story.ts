import { DEBT, RELAY_COST, friends, knowsTruth, LAST_DAY, type GameState, type NpcId, type RelId, type Need, type Skill } from "./state";

/** What a story beat is allowed to do to the world. Implemented by Game. */
export interface Api {
  s: GameState;
  rel(id: RelId, n: number): void;
  flag(k: string, v?: number): void;
  money(n: number): void;
  need(k: Need, n: number): void;
  skill(k: Skill, n: number): void;
  item(k: "groceries" | "fish" | "pastry", n: number): void;
  pass(min: number): void;
  toast(t: string): void;
  letter(id: LetterId): void;
  job(kind: "cafe" | "joinery" | "surgery"): void;
  ending(id: EndingId): void;
}
export type Fx = (g: Api) => void;
export type Speaker = NpcId | "me" | "" | "danny";
export type Line = [Speaker, string] | { do: Fx } | { choice: Choice[] };
export interface Choice {
  t: string;
  /** Hidden unless true. */
  if?: (s: GameState) => unknown;
  /** Shown, but locked with this reason unless `ok` is true. */
  lock?: string;
  ok?: (s: GameState) => unknown;
  then?: Line[] | ((s: GameState) => Line[]);
  fx?: Fx;
}

export const PEOPLE: Record<NpcId, { name: string; role: string }> = {
  walt: { name: "Walt Brannock", role: "Harbourmaster" },
  nora: { name: "Nora Quill", role: "Runs the Lantern Café" },
  marcus: { name: "Marcus Bell", role: "Joiner" },
  amara: { name: "Dr. Amara Singh", role: "Saltmere Surgery" },
  vivian: { name: "Vivian Cross", role: "Meridian Developments" },
  eli: { name: "Eli Bell", role: "Marcus's son, ten" },
};

/* -------------------------------- letters ------------------------------- */

export type LetterId = "letter1" | "letter2" | "logbook" | "ledger" | "tape";
export const LETTERS: Record<LetterId, { title: string; from: string; body: string[] }> = {
  letter1: {
    title: "Kitchen table, unsent",
    from: "Mum",
    body: [
      "Love — I have started this one nine times.",
      "You were nineteen, and you stood on that platform with one bag, and I let you get on the train believing I blamed you. I didn't know how to say it with people watching. Then I didn't know how to say it at all.",
      "It was your turn on the light that night. That is true. It is also not the whole of it. I went up there the winter after and I read back through the book, and I should have posted this letter that same day.",
      "The dog will want feeding. He pretends he hasn't been.",
      `P.S. There is a bill under the fruit bowl for £${DEBT}. I am sorry. The loan has been sold to some people called Meridian and they want it by Lantern Night.`,
    ],
  },
  letter2: {
    title: "Held at the surgery",
    from: "Mum",
    body: [
      "Amara has promised to give you this only if you come and ask, because if you haven't come and asked then you aren't ready, and I know something about not being ready.",
      "The logbook is still in the lamp room. I never took it down. I was afraid that if I brought it into the house I would have to do something about it, and the man I would have to do something about brings my shopping up on Thursdays.",
      "Go and read November. Then decide what kind of person you want to be about it. I never managed to.",
    ],
  },
  logbook: {
    title: "Saltmere Light: watch log, eleven years ago",
    from: "R. Harlow, keeper",
    body: [
      "2 Nov. Relay tripped 21:10. Reset by hand. Rang harbour office.",
      "9 Nov. Relay again. Rang harbour office. W.B. says it is in hand.",
      "14 Nov. Third time this month. It cannot be left. W.B. says it is in hand.",
      "19 Nov. LAMP DARK 22:40. Kittiwake lost on the Teeth. God forgive us.",
      "And below it, in different ink, pressed hard enough to tear the page:",
      "19 Nov, corrected. It was the relay. No one standing here could have kept it lit. It was not the watch. IT WAS NOT THE WATCH.",
    ],
  },
  ledger: {
    title: "Harbour office ledger, that same autumn",
    from: "W. Brannock",
    body: [
      "Oct 28. Light maintenance grant received. £4,100.",
      "Oct 30. Light maintenance: to St. Brendan's Hospice, acct. J. Brannock. £4,100.",
      "Nov 21. Joan passed, 4 a.m.",
      "Every month after that, for eleven years, one line in the same careful hand:",
      "Repaid to light fund. £30.",
      "The column has never been totalled. You add it up standing there. He is £140 short.",
    ],
  },
  tape: {
    title: "Cassette, “for whoever's on watch”",
    from: "Danny",
    body: [
      "[wind, an outboard ticking over]",
      "Right, is it — yeah, it's going. Kittiwake, nineteenth of November, and your captain is freezing.",
      "Nora's lent me her recorder so I can get the bell buoy for that thing she's making. And before anyone starts: nobody sent me. It's flat calm. There's meant to be shooting stars.",
      "If you're listening to this, you're up in the lamp being bored. I can see you! I'm waving. You can't see me waving.",
      "Don't wait up. Go to the party. Honestly. Somebody in this family should.",
      "[laughing] Oh, there's one. Oh, that's — did you see that?",
    ],
  },
};

/* --------------------------------- scenes ------------------------------- */

const meetWalt: Line[] = [
  ["walt", "That's never {name} Harlow."],
  ["walt", "You've got her way of standing. Like you're about to apologise to the pavement."],
  ["me", "Hello, Walt."],
  ["walt", "I'm sorry about your mum. Ruth was… well. You'll have had cards."],
  {
    choice: [
      {
        t: "“Thank you for meeting me.”",
        fx: (g) => g.rel("walt", 8),
        then: [["walt", "Someone ought to. Nobody met you going the other way."]],
      },
      {
        t: "“Is the light still out?”",
        fx: (g) => g.flag("askedLight"),
        then: [
          ["walt", "Eleven years this November."],
          ["", "He looks at the harbour, not at the lighthouse."],
        ],
      },
      { t: "Say nothing.", then: [["walt", "No. Fair enough. I never know either."]] },
    ],
  },
  ["walt", "Here's her key. Cottage is as she left it. The dog's been sleeping on the step, wouldn't come away."],
  ["walt", "Lantern Night's on Sunday. The whole town still walks down with their lamps, for the boat. Folk would like to see you there. Some of them."],
  { do: (g) => (g.flag("metWalt"), g.toast("You have the key to Mum's cottage")) },
];

const meetNora: Line[] = [
  ["nora", "Sit anywhere, I'll be… oh."],
  ["nora", "Oh, you absolute — nine Christmas cards, {name}. Nine. And you know what you put in them? “Best wishes.”"],
  {
    choice: [
      {
        t: "“I didn't know what else was allowed.”",
        fx: (g) => g.rel("nora", 10),
        then: [["nora", "Anything. Anything was allowed. You could have written “still alive, hate it here.”"]],
      },
      { t: "“You kept count.”", fx: (g) => g.rel("nora", 7), then: [["nora", "I kept the cards. Don't make it a thing."]] },
      { t: "“It was a long time ago.”", fx: (g) => g.rel("nora", -3), then: [["nora", "It was. I was there for all of it."]] },
    ],
  },
  ["nora", "Your mum had the window table. Tea, no sugar, and she'd stare at that lighthouse like it owed her money."],
  ["nora", "I'm a pair of hands short. Mornings, seventy quid a shift, before three o'clock. Come and carry things."],
  { do: (g) => (g.flag("metNora"), g.toast("Café shifts available, 07:00–15:00")) },
];

const meetMarcus: Line[] = [
  ["marcus", "Mind the sawdust. Can I help?"],
  ["me", "I'm Ruth's. From the white cottage."],
  ["marcus", "Then you own the worst back door in the county. She wouldn't let me fix it. Said the squeak was company."],
  ["marcus", "Marcus Bell. We came after… we've been here six years. My lad's usually on the pier, asking someone questions."],
  {
    choice: [
      { t: "“Did you know her well?”", fx: (g) => g.rel("marcus", 8), then: [["marcus", "She taught Eli to read a tide table. He's ten. He reads it to me at breakfast like it's the football."]] },
      { t: "“I could use some work.”", fx: (g) => g.rel("marcus", 5), then: [["marcus", "Good. I could use someone who turns up."]] },
      { t: "“I won't be here long.”", then: [["marcus", "That's what I said."]] },
    ],
  },
  ["marcus", "Eighty a shift, start before three. You'll learn something, or you'll lose a thumbnail. Usually both."],
  { do: (g) => (g.flag("metMarcus"), g.toast("Joinery shifts available, 08:00–15:00")) },
];

const meetAmara: Line[] = [
  ["amara", "You'll be {name}. I'm Dr. Singh. Amara. I looked after your mother."],
  ["me", "Was it…"],
  ["amara", "It was quick, at the end, and she was not alone. The dog was on the bed. I pretended not to notice."],
  {
    choice: [
      { t: "“Thank you for being with her.”", fx: (g) => g.rel("amara", 10), then: [["amara", "She beat me at cards the night before. I want that on the record."]] },
      { t: "“Why did nobody call me?”", fx: (g) => g.rel("amara", 3), then: [["amara", "I asked her three times. She said you'd come if you were called, and she wanted you to come without it."]] },
    ],
  },
  ["amara", "She left something with me. I'll be honest, I promised to be careful about when I hand it over. Come and talk to me again. Tomorrow, perhaps, once you've slept."],
  ["amara", "And if you need money, I need my prescriptions walked round town. Forty pounds, two hours, and people will talk your ear off."],
  { do: (g) => (g.flag("metAmara"), g.toast("Surgery rounds available, 09:00–16:00")) },
];

const meetEli: Line[] = [
  ["eli", "You're standing on my spot. It's fine. It's the best spot, though."],
  ["eli", "High water's at 14:12. Are you the one from the lighthouse?"],
  {
    choice: [
      { t: "“I used to be.”", fx: (g) => g.rel("eli", 10), then: [["eli", "You can't used to be. It's either yours or it isn't."]] },
      { t: "“Who told you that?”", fx: (g) => g.rel("eli", 6), then: [["eli", "Mrs. Harlow. She said you could do the stairs in forty seconds. I can do them in… I mean, I don't know how many stairs there are."]] },
    ],
  },
  { do: (g) => g.flag("metEli") },
];

const meetVivian: Line[] = [
  ["vivian", "You must be {name}. The paperwork only says “heir.” Vivian Cross, Meridian."],
  ["vivian", "I'm sorry for your loss. I'm also the person who owns your mother's loan, so let me be useful rather than sympathetic."],
  ["vivian", "Forty-eight thousand for the cottage and the lease on the lighthouse. The debt disappears. You'd be on a train by the evening."],
  {
    choice: [
      { t: "“What happens to the light?”", then: [["vivian", "It comes down. It's been a very tall wall for eleven years. We'd put flats there. Good ones. People here need work more than they need a silhouette."]] },
      { t: "“It's not for sale.”", fx: (g) => g.rel("vivian", 4), then: [["vivian", "Everyone says that before they've opened the post."]] },
    ],
  },
  ["vivian", "The offer stands until Sunday night. I don't haggle, and I don't lie. It saves time."],
  { do: (g) => g.flag("metVivian") },
];

const amaraLetter: Line[] = [
  ["amara", "You look like you've slept. Or at least lain down in the right direction."],
  ["me", "You said she left something."],
  ["amara", "She made me promise you'd have to ask. She was a very annoying patient."],
  { do: (g) => g.letter("letter2") },
  ["amara", "I haven't read it. I have wanted to. If it's a heavy one, my door is that one there."],
  { do: (g) => g.rel("amara", 6) },
];

const eliKey: Line[] = [
  ["eli", "If someone found something, and it wasn't theirs, but they only kept it so nobody would throw it in the sea… is that stealing?"],
  {
    choice: [
      {
        t: "“That sounds more like looking after.”",
        fx: (g) => (g.rel("eli", 12), g.rel("marcus", 3)),
        then: [["eli", "That's what I thought. That's what I *said*. To myself."]],
      },
      { t: "“Eli. Have you got the lighthouse key?”", fx: (g) => g.rel("eli", 4), then: [["eli", "…You're quite good at this."]] },
    ],
  },
  ["eli", "Mr. Brannock threw it off the pier. I saw him. In the spring. He stood there for ages first. It landed on the mud, though, 'cause it was low water. He never checks the table."],
  ["eli", "Here. There's a hundred and four steps. I counted them from the outside."],
  { do: (g) => (g.flag("key"), g.toast("You have the lighthouse key")) },
];

const noraTape: Line[] = [
  ["nora", "Stay a second. Turn the sign round, would you? Pretend we're shut."],
  ["nora", "I lent Danny my tape recorder. That night. He wanted the sound of the bell buoy, for a stupid project I was doing."],
  ["nora", "They found it in the dry locker. The police gave it back to me in a sandwich bag. I've had it eleven years and I've played it once."],
  ["me", "Nora."],
  ["nora", "I should've told you. I thought: if I'd not asked him for the bell. And then you'd gone, and I thought, well, {name} already knows whose fault it is."],
  {
    choice: [
      { t: "“You were a kid who wanted to hear a bell.”", fx: (g) => g.rel("nora", 14), then: [["nora", "So were you. Well. You were a kid who wanted to go to a party."]] },
      { t: "“We could have carried it together.”", fx: (g) => (g.rel("nora", 10), g.need("mood", 5)), then: [["nora", "We're here now. I've got one end. You get the other."]] },
      { t: "Take the tape without a word.", fx: (g) => g.rel("nora", -4), then: [["nora", "Okay. Yeah. Okay."]] },
    ],
  },
  { do: (g) => (g.flag("hasTape"), g.toast("Danny's cassette: play it at the desk at home")) },
];

const noraEvening: Line[] = [
  ["nora", "Shift's over and I'm still standing up. That's a disease."],
  ["nora", "Look at that. That's what I get instead of a pension."],
  ["", "The sun is going down behind the headland. She doesn't move over, exactly, but there's room at the railing now."],
  ["nora", "I had a flat picked out in Leeds, you know. The year after. I'd measured for curtains. And then somebody had to do Ruth's window table."],
  {
    choice: [
      {
        t: "Take her hand.",
        fx: (g) => (g.flag("noraLove"), g.flag("noraEve"), g.rel("nora", 15), g.need("mood", 20)),
        then: [["nora", "…Your hands are freezing."], ["nora", "No, leave it. I didn't say stop."]],
      },
      {
        t: "“You're the best friend I ever had.”",
        fx: (g) => (g.flag("noraPartner"), g.flag("noraEve"), g.rel("nora", 12), g.need("mood", 15)),
        then: [["nora", "Then stay and be it. I'm serious. Half the café. I'm rubbish at the books, and you look like someone who enjoys a column."]],
      },
      { t: "“You could still go, you know.”", fx: (g) => (g.flag("noraEve"), g.rel("nora", 6)), then: [["nora", "I know I could. That's a nice thing to say. I hate it."]] },
    ],
  },
];

const marcusEvening: Line[] = [
  ["marcus", "He's got you doing the tide table, hasn't he."],
  ["eli", "High water 02:40. You'll be asleep."],
  ["marcus", "His mum left when he was three. Nobody died, nobody shouted. She just wanted a different life and went and got it. I was angry for about a year, and then I was mostly tired."],
  ["marcus", "I moved us here because it was the furthest the van would go."],
  {
    choice: [
      {
        t: "Lean your shoulder against his.",
        fx: (g) => (g.flag("marcusLove"), g.flag("marcusEve"), g.rel("marcus", 15), g.need("mood", 20)),
        then: [["", "He goes very still, the way he does before a difficult cut."], ["marcus", "Right. Good. I'm not going to say anything clever, so don't wait for it."]],
      },
      {
        t: "“You've built something good here.”",
        fx: (g) => (g.flag("marcusPartner"), g.flag("marcusEve"), g.rel("marcus", 12), g.need("mood", 12)),
        then: [["marcus", "“Bell & Son.” The son wants to be a harbourmaster. There's space on the sign, if you know anyone who's decent with a chisel."]],
      },
      { t: "“I know something about leaving.”", fx: (g) => (g.flag("marcusEve"), g.rel("marcus", 6)), then: [["marcus", "I'd worked that out. You keep looking at the bus."]] },
    ],
  },
];

const confront: Line[] = [
  ["walt", "Evening. Wind's going round."],
  ["me", "I've read the logbook, Walt."],
  ["walt", "…Ah."],
  ["me", "And your ledger."],
  ["", "The bell buoy rings four times before he says anything."],
  ["walt", "It was forty-one hundred pounds. They'd have moved her to a ward in the city. She wanted to hear the water. That's all it bought. Nineteen more days of hearing the water."],
  ["walt", "I thought I'd have the winter to put it right. I thought, it's only a relay. I thought it would hold."],
  ["walt", "I watched you get on that train thinking it was you. I had it in my mouth to say. I've had it in my mouth for eleven years."],
  {
    choice: [
      {
        t: "“She'd have done the same for me.”",
        fx: (g) => (g.flag("forgave"), g.flag("confronted"), g.rel("walt", 35), g.need("mood", 15)),
        then: [
          ["walt", "Don't. Don't be kind about it, I shan't be able to…"],
          ["", "You sit with him until the lamps come on along the front."],
          ["walt", "I've a hundred and forty left to pay back. It's in my coat. It's been in my coat a week, I couldn't write the line. Take it. Buy the relay."],
          { do: (g) => (g.money(RELAY_COST), g.toast(`Walt gave you £${RELAY_COST}`)) },
        ],
      },
      {
        t: "“The whole town should hear this. Sunday.”",
        fx: (g) => (g.flag("willExpose"), g.flag("confronted"), g.rel("walt", -40)),
        then: [["walt", "Aye. They should. I'll be there. I'll not make you look for me."]],
      },
      {
        t: "“I don't know what to do with this yet.”",
        fx: (g) => (g.flag("confronted"), g.rel("walt", 3)),
        then: [["walt", "No. Well. You know where I am. I've never been anywhere else."]],
      },
    ],
  },
];

/** The first scene whose condition holds is played when you talk to someone. */
export const SCENES: { npc: NpcId; id: string; when: (s: GameState) => unknown; lines: Line[] }[] = [
  { npc: "walt", id: "s_walt", when: (s) => !s.flags.metWalt, lines: meetWalt },
  { npc: "nora", id: "s_nora", when: (s) => !s.flags.metNora, lines: meetNora },
  { npc: "marcus", id: "s_marcus", when: (s) => !s.flags.metMarcus, lines: meetMarcus },
  { npc: "amara", id: "s_amara", when: (s) => !s.flags.metAmara, lines: meetAmara },
  { npc: "vivian", id: "s_vivian", when: (s) => !s.flags.metVivian, lines: meetVivian },
  { npc: "amara", id: "s_letter2", when: (s) => s.flags.letter1 && !s.flags.letter2 && s.rel.amara >= 20 && s.day >= 2, lines: amaraLetter },
  { npc: "eli", id: "s_eli", when: (s) => !s.flags.metEli, lines: meetEli },
  { npc: "eli", id: "s_key", when: (s) => !s.flags.key && s.rel.eli >= 14 && s.day >= 2, lines: eliKey },
  { npc: "walt", id: "s_confront", when: (s) => knowsTruth(s) && !s.flags.confronted && s.min >= 18 * 60, lines: confront },
  { npc: "nora", id: "s_tape", when: (s) => !s.flags.hasTape && s.rel.nora >= 36 && s.day >= 3 && s.zone === "cafe", lines: noraTape },
  { npc: "nora", id: "s_noraEve", when: (s) => s.flags.hasTape && !s.flags.noraEve && s.rel.nora >= 50 && s.day >= 4 && s.zone === "town" && s.min >= 17 * 60, lines: noraEvening },
  { npc: "marcus", id: "s_marcusEve", when: (s) => !s.flags.marcusEve && s.rel.marcus >= 36 && s.day >= 3 && s.min >= 17 * 60, lines: marcusEvening },
];

/* ------------------------------- small talk ------------------------------ */

const CHAT: Record<NpcId, Line[][]> = {
  walt: [
    [["walt", "Ruth used to bring me the crossword half done. She'd do the hard half. Leave me the easy ones, so I'd feel clever."]],
    [["walt", "Forty years I've written down every boat in and every boat out. There's only the one doesn't balance."]],
    [["walt", "You see that young woman from Meridian? She asked me for the depth at the harbour mouth. First person in ten years to ask me for a number."]],
    [["walt", "Joan always said I'd talk to a bollard. I do. They're good listeners."]],
    [["walt", "Fog tomorrow, or not. I used to be sure about weather."]],
  ],
  nora: [
    [["nora", "Table four just asked if the milk was “local.” I pointed at the cow."]],
    [["nora", "Do you remember when Danny put a crab in the vicar's hat? He came in last week, the vicar. Told me it like it was his favourite day."]],
    [["nora", "I've changed the menu twice in ten years and both times there was a petition."]],
    [["nora", "You've got your face back, you know. You came in here Monday wearing somebody else's."]],
    [["nora", "If this place ever goes under I'm taking the coffee machine and living in the woods with it."]],
  ],
  marcus: [
    [["marcus", "Oak moves. People think you cut it and it's finished. It's still deciding for about ten years."]],
    [["marcus", "Eli asked me what the lighthouse was for if it doesn't light. I said it's for remembering. He said that's not on the chart."]],
    [["marcus", "Vivian offered me the fit-out on those flats. Two years' work. I haven't said no. I'd like to be the sort of man who'd said no."]],
    [["marcus", "Your mum's back door. I'm just saying. I've got a hinge here with its name on it."]],
    [["marcus", "I like the quiet here. It's got a lot in it."]],
  ],
  amara: [
    [["amara", "Half of what I treat is loneliness with a cough on top."]],
    [["amara", "Drink water. Sleep. Eat something that was once a plant. That's six years of medical school, free of charge."]],
    [["amara", "Your mother had a theory that the town went dark when the lamp did. As a doctor, I'd call it unproven. As a resident, I'd call it correct."]],
    [["amara", "Guilt is a very poor painkiller, and people take it for years."]],
    [["amara", "I came for a six-month post. That was eight years ago. Do be careful."]],
  ],
  vivian: [
    [["vivian", "You think I like this? I grew up in a town like this. It didn't have a Meridian. It has a petrol station now, and that's closed."]],
    [["vivian", "The café does a remarkable flat white. I'd keep the café. I put that in the plan, in writing."]],
    [["vivian", "I looked up the light. Built 1871. Do you know what it costs to be sentimental about masonry? I do. I have the figure."]],
    [["vivian", "You're harder to dislike than I'd budgeted for."]],
  ],
  eli: [
    [["eli", "Did you know a lighthouse isn't just “on”? They've all got a pattern. Ours is two flashes and then a wait. Mrs. Harlow made me learn it."]],
    [["eli", "I saw a seal. It had Mr. Brannock's face. Exactly his face."]],
    [["eli", "Dad's been humming since you came. It's really annoying. Don't tell him to stop."]],
    [["eli", "When I'm harbourmaster I'm going to check everything twice and write it down in pen."]],
    [["eli", "Are you staying? You don't have to say. I just need to know for my list."]],
  ],
};

const GREET: Record<NpcId, (s: GameState) => string> = {
  walt: (s) => (s.flags.forgave ? "There you are. I've put the kettle on, for what it's worth." : s.flags.willExpose ? "Sunday, then." : "Mind yourself on the wet boards."),
  nora: (s) => (s.flags.noraLove ? "Hello, you. I've got flour on me, stay back. Or don't." : s.rel.nora > 45 ? "Here's trouble. What do you need?" : "What can I get you?"),
  marcus: (s) => (s.flags.marcusLove ? "You're letting the good light in. Stay there." : s.rel.marcus > 40 ? "Morning, or whatever it is. Pull up a crate." : "All right?"),
  amara: (s) => (s.needs.energy < 25 ? "You look dreadful. I mean that clinically." : "How are you? The real answer, please."),
  vivian: () => "Have you thought about it?",
  eli: (s) => (s.flags.lampFixed ? "Is it really going to work? Really really?" : "Hi. Low water's nearly now."),
};

const sellConfirm: Choice[] = [
  { t: "Sign it.", fx: (g) => g.ending("sold") },
  { t: "“No. Not today.”", then: [["vivian", "Then I'll see you at the lanterns. I do like the lanterns."]] },
];

/** Everything you can do with someone when no story scene is waiting. */
export function hub(id: NpcId, s: GameState): Line[] {
  const today = s.day;
  const h = s.min / 60;
  const chatted = s.flags["chat_" + id + today];
  const gifted = s.flags["gift_" + id + today];
  const n = s.flags["chatn_" + id] ?? 0;
  const topics = CHAT[id];
  const c: Choice[] = [
    {
      t: chatted ? "Stand around a bit longer" : "Talk for a while",
      fx: (g) => {
        g.pass(20);
        g.need("mood", chatted ? 2 : 7);
        if (!chatted) {
          g.rel(id, 7 + Math.min(4, g.s.skills.charm));
          g.skill("charm", 0.25);
          g.flag("chat_" + id + today);
          g.flag("chatn_" + id, n + 1);
        }
      },
      then: topics[n % topics.length],
    },
  ];
  if (id !== "vivian") {
    c.push({
      t: `Give ${id === "eli" ? "him" : "them"} a warm pastry`,
      if: () => s.items.pastry > 0 && !gifted,
      fx: (g) => (g.item("pastry", -1), g.rel(id, 8), g.flag("gift_" + id + today)),
      then: [[id, id === "eli" ? "Is it the ones with the sugar? It's the ones with the sugar." : "For me? Go on, then. You didn't get this from me, I'm meant to be cutting down."]],
    });
  }
  const worked = s.flags["work" + today + (id === "nora" ? "c" : id === "marcus" ? "j" : "s")];
  if (id === "nora" && s.zone === "cafe") {
    c.push(
      { t: "Work a café shift (4 h, £70 + tips)", lock: worked ? "Already worked today" : h >= 15 ? "Too late today" : "You're exhausted", ok: () => !worked && h < 15 && s.needs.energy >= 22, fx: (g) => g.job("cafe") },
      { t: "Order the fish pie (£9)", lock: "Not enough money", ok: () => s.money >= 9, fx: (g) => (g.money(-9), g.need("hunger", 48), g.need("mood", 6), g.pass(30)), then: [["nora", "Eat it while it's hot. No, hotter than that."]] },
      { t: "Buy a pastry to take away (£4)", lock: "Not enough money", ok: () => s.money >= 4, fx: (g) => (g.money(-4), g.item("pastry", 1)) },
      { t: `Sell your fish (${s.items.fish} × £14)`, if: () => s.items.fish > 0, fx: (g) => (g.money(14 * g.s.items.fish), g.item("fish", -g.s.items.fish)), then: [["nora", "Now *that's* local."]] },
    );
  }
  if (id === "marcus") {
    if (h < 17)
      c.push({ t: "Work a joinery shift (4 h, £80)", lock: worked ? "Already worked today" : h >= 15 ? "Too late today" : "You're exhausted", ok: () => !worked && h < 15 && s.needs.energy >= 28, fx: (g) => g.job("joinery") });
    c.push({
      t: `Order the relay (£${RELAY_COST})`,
      if: () => s.flags.logbook && !s.flags.relay,
      lock: "Not enough money",
      ok: () => s.money >= RELAY_COST,
      fx: (g) => (g.money(-RELAY_COST), g.flag("relay"), g.toast("You have the relay")),
      then: [
        ["marcus", "I may already have ordered it. A while ago. Ruth asked me to price it, and then I couldn't stand it sitting in a catalogue."],
        ["marcus", "It wants a steady hand. Don't fit it tired."],
      ],
    });
  }
  if (id === "amara" && h < 17.5) {
    c.push(
      { t: "Walk the prescriptions round (2 h, £40)", lock: worked ? "Already done today" : h >= 16 ? "Too late today" : "You're exhausted", ok: () => !worked && h < 16 && s.needs.energy >= 14, fx: (g) => g.job("surgery") },
      { t: "Ask her to look you over", if: () => !s.flags["check" + today], fx: (g) => (g.flag("check" + today), g.need("energy", 12), g.pass(30)), then: [["amara", "You're run down, not broken. Sit there for ten minutes and drink this. No, all of it."]] },
    );
  }
  if (id === "walt" && s.flags.confronted && !s.flags.forgave) {
    c.push({
      t: "“I've thought about it. I'm not going to carry it any more. Nor should you.”",
      fx: (g) => (g.flag("forgave"), g.flag("willExpose", 0), g.rel("walt", 40), g.need("mood", 15), g.money(RELAY_COST), g.toast(`Walt gave you £${RELAY_COST}`)),
      then: [["", "He takes his cap off, and then doesn't seem to know what to do with it."], ["walt", "This is the last of what I owe the light. Put it in the lamp. Please."]],
    });
  }
  if (id === "walt" && !s.flags.key && s.flags.letter1)
    c.push({ t: "“Who has the lighthouse key?”", then: [["walt", "Lost. Years back."], ["", "He says it to the harbour. Further down the pier, a boy looks up, and then very quickly down."]] });
  if (id === "vivian") {
    c.push(
      { t: "“Who else have you bought out?”", if: () => !s.flags.vivAsk, fx: (g) => (g.flag("vivAsk"), g.rel("vivian", 6)), then: [["vivian", "Nobody. You're the first piece. If the light stays, the whole scheme goes to a town forty miles up the coast. So, you see, I do actually need you to say yes. I've no idea why I told you that."]] },
      { t: "Take the £48,000", then: () => [["vivian", "Just here, and here. You'll be out of all this by tonight."], { choice: sellConfirm }] },
    );
  }
  c.push({ t: "“I should get on.”" });
  return [[id, GREET[id](s)], { choice: c }];
}

export function talkTo(id: NpcId, s: GameState): { key: string; lines: Line[] } {
  if (s.day === LAST_DAY && s.min >= 18.5 * 60) return { key: "night", lines: [[id, NIGHT[id](s)]] };
  const sc = SCENES.find((x) => x.npc === id && !s.flags[x.id] && x.when(s));
  if (sc) return { key: sc.id, lines: [{ do: (g) => g.flag(sc.id) }, ...sc.lines] };
  return { key: "hub", lines: hub(id, s) };
}

const NIGHT: Record<NpcId, (s: GameState) => string> = {
  walt: (s) => (s.flags.forgave ? "Joan loved this. She'd have liked you up there tonight." : s.flags.willExpose ? "I'm here. I said I would be." : "Two flashes and a wait. I still count it, you know. In the dark."),
  nora: (s) => (s.flags.noraLove ? "I saved you a lantern. I saved you one last year as well." : "Eleven years, and I still look for you in the crowd. And here you are, being tall in it."),
  marcus: () => "Eli's made his own lantern. It's a tide table. He's set fire to a tide table.",
  amara: () => "No one has coughed on me in an hour. It's a miracle.",
  vivian: () => "It's rather beautiful. I'll deny saying it.",
  eli: (s) => (s.flags.lampFixed ? "Go UP. Go up and DO it." : "It's so dark over there. You can't even tell where the rocks are."),
};

/* --------------------------------- finale -------------------------------- */

export function finale(s: GameState): Line[] {
  const f = s.flags;
  const pals = friends(s).length;
  const c: Choice[] = [
    { t: "Climb the tower and light the lamp", lock: "The light still isn't repaired", ok: () => f.lampFixed, fx: (g) => g.ending(f.debtPaid ? (f.forgave ? "safeharbour" : "keeper") : pals >= 3 ? "hat" : "onenight") },
    {
      t: "Read the logbook aloud, all of it",
      if: () => knowsTruth(s) && !f.forgave,
      fx: (g) => g.ending("justice"),
    },
    { t: f.noraLove ? "Stay by the water with Nora" : "Go and help Nora with the café trays", if: () => (f.noraLove || f.noraPartner) && s.rel.nora >= 55, fx: (g) => g.ending("nora") },
    { t: "Walk back up the front with Marcus and Eli", if: () => (f.marcusLove || f.marcusPartner) && s.rel.marcus >= 50, fx: (g) => g.ending("marcus") },
    { t: "Let Vivian have it", if: () => f.metVivian, fx: (g) => g.ending("sold") },
    { t: "Catch the 21:40", fx: (g) => g.ending("bus") },
    { t: "Put your lantern on the water and go home", fx: (g) => g.ending(f.debtPaid ? "ordinary" : pals >= 3 ? "hat" : "adrift") },
  ];
  return [
    ["", "They come down in ones and twos, and then all at once. A few hundred lights along the harbour wall, and out past the headland, nothing: the place where a light should be."],
    ["walt", "Kittiwake. Daniel Harlow, twenty-two. Eleven years."],
    ["", "Nobody says anything for a while. Then somebody's baby does, and people laugh, and breathe out."],
    ["me", "It's now, then. Whatever I'm going to do."],
    { choice: c },
  ];
}

/* --------------------------------- endings ------------------------------- */

export type EndingId = "safeharbour" | "keeper" | "hat" | "onenight" | "justice" | "nora" | "marcus" | "sold" | "bus" | "ordinary" | "adrift" | "burnout";

export const ENDINGS: Record<EndingId, { title: string; clue: string; lit?: boolean; hour: number; view: "lamp" | "front" | "pier" | "bus" | "beach" | "home"; text: string[] }> = {
  safeharbour: {
    title: "Two Flashes and a Wait",
    clue: "Pay the debt, mend the light, and forgive the person hardest to forgive.",
    lit: true,
    hour: 21,
    view: "lamp",
    text: [
      "It takes you fifty-one seconds to climb the stairs. Walt takes nine minutes, and you wait for him.",
      "You put his hand on the switch and yours on top of it.",
      "The relay clicks. It holds. The light goes out over the Teeth, over the bell buoy, over everyone's upturned faces, twice. And then it waits.",
      "Down on the pier a boy with a stopwatch shouts that it's right. It's exactly right.",
    ],
  },
  keeper: {
    title: "The Keeper of the Light",
    clue: "Clear what's owed and bring the lamp back.",
    lit: true,
    hour: 21,
    view: "lamp",
    text: [
      "You do it alone, because it was always one person's job, and you were always meant to come back and finish the shift.",
      "The lamp warms from orange to white. Eleven years of dark go out of the harbour like a tide.",
      "In the log, under your mother's hand, you write the date, and the time, and: Lit.",
    ],
  },
  hat: {
    title: "The Whole Town, in a Hat",
    clue: "Be short of money, but not of friends.",
    hour: 20.5,
    view: "front",
    text: [
      "You're still short when Vivian checks her watch. You've started to explain when Nora takes Walt's cap off his head and drops a twenty in it.",
      "It goes along the harbour wall hand to hand, past the vicar and the surgery and table four. It comes back heavy. There is a button in it, and an IOU for a door hinge.",
      "Vivian counts it twice. She adds the last three pounds herself and says that if you ever mention it, she'll sue.",
    ],
  },
  onenight: {
    title: "One Night's Light",
    clue: "Mend the lamp, but lose the house.",
    lit: true,
    hour: 21.5,
    view: "beach",
    text: [
      "In the morning it will belong to Meridian. Tonight it belongs to whoever is standing at the switch.",
      "You keep it lit until dawn, two flashes and a wait, for one boat that isn't coming and every boat that ever might.",
      "They photograph it from as far off as the county road. The next spring, when the bulldozers are due, eleven thousand people have signed something.",
    ],
  },
  justice: {
    title: "What the Water Keeps",
    clue: "Find the truth, and make everyone hear it.",
    hour: 20,
    view: "pier",
    text: [
      "You read November out loud. Then you read October out of the ledger, and somewhere around the hospice your voice goes strange, but you finish it.",
      "Nobody shouts. That's the part you'll remember. Walt unpins the badge from his coat, sets it on the harbour wall, and walks home between people who step aside.",
      "It was the truth, and it was yours to tell. You are not nineteen any more, and it was never your fault, and the whole town knows.",
      "It's quieter on the pier in the evenings now.",
    ],
  },
  nora: {
    title: "The Window Table",
    clue: "Give Nora ten years' worth of answers.",
    hour: 19.4,
    view: "front",
    text: [
      "You never do decide to stay. You just agree to do Monday's delivery, and then Tuesday's.",
      "There's a second name on the café sign by spring, painted a bit crooked, because you did it and she wouldn't let you fix it.",
      "Nobody's allowed to reserve the window table. But some mornings, before opening, there are two cups on it.",
    ],
  },
  marcus: {
    title: "Bell, Son & Harlow",
    clue: "Learn what oak does, and who Marcus is.",
    hour: 18.6,
    view: "front",
    text: [
      "Eli walks between you and announces high water for every day next week. Neither of you is listening, and he knows it, and he carries on.",
      "In the morning there's a new hinge on your mother's back door. He's left it so that it still squeaks, just slightly.",
      "It takes you two winters to make a chair that doesn't rock. It's the ugliest chair in Saltmere. It's by the stove. It's yours.",
    ],
  },
  sold: {
    title: "Forty-Eight Thousand",
    clue: "Take Vivian's offer.",
    hour: 11,
    view: "bus",
    text: [
      "The money arrives before you do. It turns out to be exactly enough to stop worrying and not quite enough to stop thinking.",
      "Meridian keeps the café. It was in the plan, in writing. They take the light down in March, from the top, and people come out to watch with their hands in their pockets.",
      "You get a card at Christmas in handwriting you'd know anywhere. It says “Best wishes.”",
    ],
  },
  bus: {
    title: "The 21:40",
    clue: "Leave the way you left before. Or not quite the same way.",
    hour: 21.6,
    view: "bus",
    text: [
      "You sit on the harbour side this time, so you can see it go.",
      "The dog has his chin on your knee. You hadn't planned on the dog.",
      "Some people are meant to come back for good. You were meant to come back for a week. Lanterns go by the window, and then hedges, and then your own face, which you find you can look at.",
    ],
  },
  ordinary: {
    title: "An Ordinary Life",
    clue: "Pay what's owed and ask for nothing else.",
    hour: 7.5,
    view: "home",
    text: [
      "In the morning you put the kettle on, and it's just a kettle, in a kitchen, in a house that's yours.",
      "The light stays dark. You mean to get to it. There's the gutter first, and the dog, and somebody has to do something about the back door.",
      "It isn't the story people would have told about you. You find that you don't mind. It's a good kettle.",
    ],
  },
  adrift: {
    title: "Adrift",
    clue: "Reach Sunday night with empty hands.",
    hour: 6.2,
    view: "beach",
    text: [
      "The locksmith is very polite about it.",
      "You walk along the tideline with one bag and the dog, the way you once walked to a train, and behind you somebody is measuring your mother's windows.",
      "Nobody was unkind. You just never got round to telling anyone you were in trouble. It's a family habit.",
    ],
  },
  burnout: {
    title: "The Empty Cup",
    clue: "Look after everything but yourself.",
    hour: 14,
    view: "home",
    text: [
      "You wake in the surgery with a drip in your arm and Amara asleep in the chair, and it's Tuesday, and Sunday has gone on without you.",
      "“She did this too,” Amara says, when you've both had some water. “Your mother. She thought if she stopped she'd have to feel it.”",
      "The house will go. You will not. She says that second part again until you nod.",
    ],
  },
};

/** What became of everyone, given how this particular week went. */
export function epilogue(id: EndingId, s: GameState): string[] {
  const f = s.flags;
  const out: string[] = [];
  const lit = !!ENDINGS[id].lit;
  if (id === "justice") out.push("Walt left on a Thursday. He'd paid the last £140 into the light fund. No one had asked him to.");
  else if (f.forgave) out.push("Walt closed the ledger that winter, and started doing the hard half of the crossword.");
  else if (knowsTruth(s)) out.push("You never told anyone about the ledger. Walt nods to you every morning, and it costs him something every time.");
  else out.push("You never learned why Walt couldn't look at the lighthouse.");
  if (id !== "nora") out.push(f.tape ? "Nora finished her project eleven years late. It's four minutes of a bell, and someone laughing at a shooting star." : s.rel.nora >= 40 ? "Nora sends you photographs of the sea with no message. You always know what she means." : "Nora still keeps your cards in the drawer under the till.");
  if (id !== "marcus") out.push(s.rel.marcus >= 40 ? "Marcus turned down the flats. He'd like it noted that he was nearly certain." : "Marcus took the contract on the flats, forty miles up the coast.");
  out.push(lit ? "Eli keeps the watch log now. In pen. He checks everything twice." : s.rel.eli >= 30 ? "Eli still sets his stopwatch by a light that isn't there. He says it's for practice." : "Eli has stopped asking what the lighthouse is for.");
  if (s.rel.biscuit >= 50) out.push("Biscuit sleeps on the bed. This was never discussed.");
  return out;
}
