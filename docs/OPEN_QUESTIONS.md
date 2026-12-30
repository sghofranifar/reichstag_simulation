# Open questions for the teacher

## Where the sources disagree

- Unemployment in winter 1929/30: LeMO says it passed five million in February 1930. bpb says more than three million in winter 1929/30. The app uses neither figure yet.
- Was the BVP part of the coalition? bpb writes "Zentrum/BVP". LeMO's cabinet list names only SPD, Zentrum, DVP and DDP in its heading, but lists a BVP minister (Schätzel, post).
- Was it a coalition at all? In July 1928 the BVP speaker called it a "Kabinett der Persönlichkeiten", and Scholz (DVP) quoted Müller as saying it was no coalition government. Later historians call it the Große Koalition. This could be a useful discussion point.
- DNVP in 1928: the Bundestag table gives 14.3% and 73 seats. LeMO gives 14.2% and speaks of 78 deputies. The app uses the Bundestag table.
- 1932 percentages: the Bundestag table and the Bundestag's own explanatory text differ. For July the DNVP has 5.9% in the table and 6.2% in the text, the DVP 1.2% and 3.5%. The app uses the table.
- Election of 1920: the Bundestag table gives 459 seats in total, but its parties add up to 460. The Bundestag article gives the SPD 102 and the USPD 84 seats, the table 103 and 83. LeMO gives slightly different percentages. The app shows the table and names the conflict.
- Seats of the BVP in 1919: the Bundestag table gives none. The other parties already add up to 423, so its deputies are probably inside the Zentrum's 91. This is our inference, and the app says "probably".
- Votes of 1930 and 1932: the result announced in the chamber differs from the final printed list. July 1930: 236 to 221 announced, 236 to 222 printed. September 1932: 513 to 32 announced, 512 to 42 printed. The app uses the printed lists.
- Cruiser vote: bpb says all parties of the centre and the right voted for the cruiser. The roll call shows that the eight Bauernpartei deputies abstained.
- Capacity of the unemployment insurance: LeMO says 1.4 million people, bpb says about 700,000. The app uses neither figure.

## Facts that are still missing

- Exact make-up of KPD and SPD voters in 1928. Falter et al. (1986) should have this.
- Vote share of the Wirtschaftspartei in 1928 and 1930. The Bundestag table counts it under "Sonstige", so the app shows the share of all small parties together.
- Seats of the Wirtschaftspartei after the election of July 1932 in the election table. The roll call of 12 September 1932 lists two of its deputies. The app counts them under Others.
- Lesson length, number of groups.

## Weak points in the info boxes

- The voter descriptions for DDP, DVP and DNVP come from a bpb text about the parties at their foundation. The app says so. A source for 1928 would be better.
- Two red lines (DDP, BVP) are our interpretation. The app marks them.
- All English translations of the source extracts were made for this project.

## Decisions

- Decided by the teacher: a student group plays the DNVP. The party was antisemitic and campaigned with the NSDAP in 1929. The extract chosen here contains no antisemitism.
- Decided by the teacher: no group plays the NSDAP, in none of the four rounds. The rule comes from the build brief ("Students never write or perform Nazi speeches").
  - For the rule: a speech in the role would repeat propaganda in class, some students could be hurt by it or enjoy it, and with 12 of 491 seats in 1928 the group would have little to negotiate.
  - Against the rule: students may ask why this party is missing, its appeal to voters stays unexplained, and the DNVP, which was also antisemitic, is played by a group. In July 1932 the NSDAP is the largest party, so the gap becomes much larger.
  - What the app does now: it shows the seats of the NSDAP and casts its votes as printed in the roll call.
  - Still open: an info box about the NSDAP written from the outside and based on sources, or a task in which every group analyses its strategy.
- Should the BVP be a student group or be played by the app? It had 16 seats.
- Decided by the teacher: the app gets a 3D chamber already now. Build steps 2 and 3 were done together for the first round.

- The German word Protokoll is called "minutes" in English. "Protocol" would be a false friend, and "Reichstag minutes" is the usual term for the Reichstagsprotokolle.

## Please check in round 1 (cruiser vote)

- Room to negotiate: the file session1.json lists under "open" which votes a group may choose besides the party line. This is a model assumption. At the moment KPD, DDP, Zentrum and DVP may abstain, the SPD and the BVP may choose freely, and the DNVP must vote no.
- The numbers and reasons in rules.json are model assumptions.
- The DNVP group sees a note that forbids antisemitic statements in the speech. The note is in session1.json under "speechNotes".
- The per-party votes of 16 November 1928 were counted by hand from the printed roll call. The sums match the official result: 202, 257 and 8.

## Please check in rounds 2 to 4

- Room to negotiate ("open" in the session files) is a model assumption. Round 2: the DNVP may choose freely, the SPD, KPD, DDP, BVP and DVP may abstain. Round 3: the SPD may choose freely, DDP/Staatspartei, BVP and DVP may abstain. Round 4: SPD, Zentrum, BVP and DVP may abstain. All others are bound.
- A student group votes as one block. In July 1930 the DNVP really split (32 yes, 25 no). The app shows this in the history step.
- Round 4 cannot be turned by any group, because NSDAP and KPD hold 319 of 608 seats. This is meant as a teaching point.
- The app plays the Deutsche Staatspartei in round 4, because none of its four deputies took part in the vote.
- Group sizes in rounds 2 to 4 come from the printed roll calls and differ a little from the election results. Deputies who are missing in the printed list were kept in their group.
- Round 3: "DDP" stands for the Deutsche Staatspartei (14) and the Volksnationale group (6), elected on one list.
- Extracts are missing where the minutes print no speech of the party before the vote: BVP in July 1930, Zentrum, BVP, DVP and DNVP in September 1932. The app says so.
- The rules for rounds 2 to 4 in rules.json are model assumptions.
- Secret agreements (session 2) and the rule lab (session 3) from the build brief are still to be built.

## What is simplified in the 3D model

- The chamber is a stylised model. Wood panels, lamps, desks and the wall with flags are invented and follow no plan or photograph.
- The parties sit from left to right as seen from the president. The exact order of the small groups and the seats inside a block are simplified.
- The flags are black, red and gold, the colours of the republic. [Fact missing]: whether and where a flag hung in the chamber in 1928.
- The way of voting is simplified: figures raise a card, and those who vote yes stand up.
