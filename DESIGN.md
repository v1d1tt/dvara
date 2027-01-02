---
name: Dvara
description: An interview as a stack of soft study cards on a quiet page
colors:
  ink: 'oklch(0.38 0.028 260)'
  soft: 'oklch(0.49 0.025 260)'
  main: 'oklch(0.5 0.05 252)'
  main-hover: 'oklch(0.45 0.05 252)'
  on-main: 'oklch(0.985 0.005 250)'
  alert: 'oklch(0.49 0.11 27)'
  field: 'oklch(0.6 0.025 260)'
  line: 'oklch(0.38 0.028 260 / 0.12)'
  pick: 'oklch(0.9 0.05 60)'
  sheet: 'oklch(0.995 0.002 240)'
  page-top: 'oklch(0.978 0.005 240)'
  page-bottom: 'oklch(0.958 0.01 250)'
  sky-a: 'oklch(0.935 0.036 238)'
  sky-b: 'oklch(0.945 0.038 200)'
  sky-deep: 'oklch(0.87 0.062 215)'
  apricot-a: 'oklch(0.95 0.038 72)'
  apricot-b: 'oklch(0.932 0.038 24)'
  apricot-deep: 'oklch(0.885 0.068 42)'
  meadow-a: 'oklch(0.953 0.045 122)'
  meadow-b: 'oklch(0.94 0.04 164)'
  meadow-deep: 'oklch(0.885 0.07 145)'
  blossom-a: 'oklch(0.938 0.034 2)'
  blossom-b: 'oklch(0.93 0.032 328)'
  blossom-deep: 'oklch(0.875 0.058 348)'
  straw-a: 'oklch(0.96 0.05 104)'
  straw-b: 'oklch(0.948 0.045 80)'
  straw-deep: 'oklch(0.9 0.08 94)'
  interviewer: 'oklch(0.87 0.03 250)'
typography:
  title:
    fontFamily: 'Lexend, system-ui, sans-serif'
    fontSize: '20px'
    fontWeight: 500
    lineHeight: 1.3
  question:
    fontFamily: 'Lexend, system-ui, sans-serif'
    fontSize: '18px'
    fontWeight: 400
    lineHeight: 1.5
  heading:
    fontFamily: 'Lexend, system-ui, sans-serif'
    fontSize: '15px'
    fontWeight: 500
    lineHeight: 1.3
  subheading:
    fontFamily: 'Lexend, system-ui, sans-serif'
    fontSize: '14px'
    fontWeight: 500
    lineHeight: 1.3
  body:
    fontFamily: 'Lexend, system-ui, sans-serif'
    fontSize: '14.5px'
    fontWeight: 350
    lineHeight: 1.6
  small:
    fontFamily: 'Lexend, system-ui, sans-serif'
    fontSize: '13px'
    fontWeight: 350
    lineHeight: 1.45
  code:
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
    fontSize: '13.5px'
    fontWeight: 400
    lineHeight: 1.55
rounded:
  question-card: '18px'
  skill-card: '16px'
  tab: '14px'
  slip: '12px'
  sheet: '10px'
  button: '10px'
components:
  button-main:
    backgroundColor: '{colors.main}'
    textColor: '{colors.on-main}'
    rounded: '{rounded.button}'
    height: '44px'
    padding: '0 20px'
  button-main-hover:
    backgroundColor: '{colors.main-hover}'
  button-light:
    backgroundColor: 'oklch(1 0 0 / 0.66)'
    textColor: '{colors.ink}'
    rounded: '{rounded.button}'
    height: '44px'
    padding: '0 14px'
  button-light-hover:
    backgroundColor: '{colors.sheet}'
  question-card:
    textColor: '{colors.ink}'
    rounded: '{rounded.question-card}'
    padding: '22px 30px 28px'
  slip:
    backgroundColor: '{colors.sheet}'
    textColor: '{colors.ink}'
    typography: '{typography.question}'
    rounded: '{rounded.slip}'
    padding: '18px 20px 22px'
  skill-card:
    textColor: '{colors.ink}'
    rounded: '{rounded.skill-card}'
  sheet:
    backgroundColor: '{colors.sheet}'
    textColor: '{colors.ink}'
    rounded: '{rounded.sheet}'
    padding: '20px 22px 22px'
---

# Design

The owner chose this look on 2026-12-31 from drawn pages. The values at the top of this file are the truth. The code copies them into one token file in `web/src/ui`. A change goes into both places in one commit.

| Interview | Follow-up question |
|---|---|
| ![The question card in the middle, next topics above it, a done topic below it](docs/design/interview.png) | ![The follow-up question on a white slip over the card](docs/design/follow-up.png) |
| **Report** | **Phone** |
| ![A list of coloured skill cards, the first one is open](docs/design/report.png) | ![The interview and the report on a phone](docs/design/phone.png) |

The text in the pictures is made up.

## Overview

**The idea: a stack of study cards.** A student prepares with cards, so the interview is a stack of cards. The card in front holds the question. The next topics look out above it, and the finished ones lie below it. The report is the same stack, and each card opens and turns.

The page around the cards is quiet: a very light blue-grey, dark grey-blue text and one calm blue for the main button. Only the cards have colour. Each card blends two soft neighbour colours.

The look is calm, light and soft. The person is nervous and speaks for up to 40 minutes, so nothing shouts, blinks or competes with the question. The owner refused strong colour areas, hard contrast and large type.

There is one light theme and no dark one.

## Colors

### Pairs

Each skill has a pair of colours. The first skill of an interview is sky, then apricot, meadow, blossom and straw. The sixth is sky again.

| Pair | From | To | Deep |
|---|---|---|---|
| Sky | light blue | light cyan | `sky-deep` |
| Apricot | light orange | light rose | `apricot-deep` |
| Meadow | light yellow-green | light green | `meadow-deep` |
| Blossom | light pink | light lilac | `blossom-deep` |
| Straw | light yellow | light orange | `straw-deep` |

- A card is painted with `linear-gradient(115deg, a, b)`.
- A question has the pair of its skill. So a skill keeps its colour from the room to the report.
- A card that stands alone is sky, for example a drill or the question for visitors.
- The deep colour is only for the wash that rises with the voice.

**The colour rule.** A colour names a skill. It never says good or bad, and the name of the skill always stands next to it.

### Neutral colours

- `ink` is for text. `soft` is for small text that helps, for example a date.
- `main` is for the one main button of a page and for the focus ring.
- `sheet` is the white of slips, sheets, tables and fields.
- The page goes from `page-top` to `page-bottom` and does not move when the page scrolls.
- `line` separates rows. `field` is the border of a text field. `pick` is for selected text.
- `alert` is for the words of an error. It is never an area of colour.

### Measured contrast

| Text on | `ink` | `soft` | `main` | `alert` |
|---|---|---|---|---|
| Sheet | 9.9 | 6.2 | 5.9 | 6.5 |
| Page | 8.9 to 9.4 | 5.5 to 5.9 | 5.3 to 5.6 | 5.9 to 6.2 |
| The two colours of a card | 8.0 to 9.0 | 5.0 to 5.6 | 4.8 to 5.4 | 5.3 to 5.9 |
| Deep colours, wash of the interviewer | 6.7 to 7.5 | 4.2 to 4.7 | 4.0 to 4.5 | 4.4 to 4.9 |

- Normal text needs 4.5. So only `ink` stands on a deep colour.
- Text on the main button has 5.7, and 7.1 with the pointer on it.
- The border `field` has at least 3.1 on every light colour.
- On the drawn pages the lowest text contrast was 4.85, also while the wash moved.

## Typography

**Lexend** for everything, in the weights 350, 400 and 500. It was made for easy reading. The file comes from our own site, because the policy header allows no other source. If it does not load, the system font takes over.

| Name | Size and weight | Use |
|---|---|---|
| Title | 20 px, 500 | the name of the page |
| Question | 18 px, 400 (17 px on a phone) | the question that is open now |
| Heading | 15 px, 500 | the name of a skill or a part |
| Subheading | 14 px, 500 | a part inside a sheet |
| Body | 14.5 px, 350 | answers, quotes, normal text |
| Small | 13 px, 350, colour `soft` | dates, notes, tabs |
| Code | 13.5 px, 400, font of the computer | code and test output |

- The sizes are written in px. The code uses rem, so a larger text setting of the browser works.
- The largest text anywhere is 24 px, and only on the public home page.
- Numbers that change or stand in a column have equal widths (`tabular-nums`).
- The column keeps every line under 90 characters.
- No capital letters for whole words, no wide letter spacing, no text with a colour gradient.

## Layout

- One column in the middle: `min(680px, 100% - 48px)`, on a phone `100% - 32px`.
- The room has three rows: a bar at the top, the stack in the middle, the buttons at the bottom. The main button is always visible without scrolling.
- The bar shows the name, the time and 'End interview'. The number of the question stands on the card, once. The picture still shows it twice.
- Up to 620 px wide: the stack starts at the top, the state line has its own row above the buttons, and the dots of the score are hidden. The number stays.
- Up to 700 px high: less space around the stack, and the card is 336 px high.
- A phone up to 700 px high also shows only one tab above the card. At 320 px the bar stays in one row, and its button says only 'End'. The main button must be visible at 320 x 640 px. The drawn page did not do this yet.
- The report has 9 px between two cards.

### Pages that are not drawn yet

These are start values. The slice that builds the page shows a picture of it in its pull request.

- **More cards than fit:** at most three tabs above the card. The top one then says how many more, for example 'Networks and 2 more'. One tab below holds what is done.
- **Second follow-up:** a new slip takes the place of the first one. The card shows the sentence that the new question is about.
- **Long answer:** the card keeps its size and the answer scrolls inside it. The newest sentence is always visible.
- **Correct a word:** a click on an own sentence opens it as a text field in the same place.
- **System design (from 768 px):** as in the coding room below, with the drawing board in the white sheet.
- **Recruiter pages:** the same colours, type and buttons, in a column of up to 1,080 px. Lists and tables are white sheets with thin lines, and each row is at least 44 px high. The colour of a skill shows only in the head of its card and in the name cell of a table.
- **Closed AI scores:** a closed card with the sentence 'The AI scores open after you send your rating.'
- **Flags:** a plain row with the time and one sentence. No red and no warning sign, because a flag is a fact.
- **Setup, consent and other forms:** white sheets with one question in each part.

## Elevation & Depth

- One shadow for everything that lies on the page: `0 0 0 1px oklch(0.45 0.03 260 / 0.05), 0 1px 2px oklch(0.45 0.03 260 / 0.06), 0 10px 26px -12px oklch(0.45 0.04 260 / 0.2)`.
- A light button has only a thin ring: `0 0 0 1px` in the colour `line`.
- Cards and buttons also have a transparent border of 1 px. Windows removes shadows in its high-contrast mode, and this border then shows the edge.
- No glow, no glass effect and no blur.

## Shapes

Round corners get smaller from outside to inside: question card 18 px, skill card 16 px, tab 14 px, slip 12 px, sheet, button and field 10 px. Nothing has the form of a pill. Only the dots of a score are round.

## Components

### The room with typed answers

Slice 3 built it. ![The room on a computer and on a phone](docs/design/room.png)

- The answer field stands in the card below the question, and on the white slip for a follow-up. The card grows with the text.
- The whole first answer stays visible above the slip, because typed answers are short.
- The tab of a done question opens its answers below the card.
- The bar shows the time that is left. It stands still when one question has used 5 minutes.

### The coding room

Slice 9 built it. ![The coding room with the problem's tests, and the report with the code](docs/design/coding-room.png)

- From 768 px the question card stands on the left, 280 to 360 px wide. The white sheet on the right has two tabs, 'Problem' and 'Code'. Below 768 px the sheet stands below the card, and the page says before the start that the window is narrow.
- The phase chooses the tab that is in front. The person can change it at any time, and can always write and always speak.
- Order in the sheet: language, editor, one line on what is different, 'Run the visible tests', the results, own input, all differences. 'Run the visible tests' is a light button, because 'Send answer' is the only main one.
- The code has only the colours of the page: text, the main blue for the words of the language, numbers and texts, and soft text for comments.
- A result is a sentence, 'Test 2 did not pass', with no red and no green. The first test that did not pass is open.
- In the report the code stands below its answer, on a soft ground. Lines that show a point have the same colour and line as a sentence.

### The first page and the question for visitors

Slice 5 built them. ![The first page, the result of one question, and the first page on a phone](docs/design/try-one-question.png)

- The sky card holds the offer, the notice where the answers go, and the one main button. A signed-in person gets the way to the practice page in its place.
- The room is the same as in an interview, with one card and no tabs.
- The result says with words which points were explained. 'Explained' is stronger text, 'Not explained' is small text. No colour, because a colour never says good or bad.
- When a person has to choose how to go on, the choices stand next to 'Try again' at the bottom of the room.

### The setup

Slice 7 built it. ![The part for the CV with the facts that were found](docs/design/setup.png)

- One white sheet for each source, and one for the plan. Each sheet saves by itself, so no main button stands at the end.
- The first sheet says what happens with the texts, before anybody can send one.
- A fact is one line. Below it, in small type, stands the piece that it comes from. A fact opens in place to be changed.
- A button that deletes names its part: 'Delete your CV'.

### Openings of a team

Slice 13 built them. ![The guide of an opening with one skill open](docs/design/opening.png)

- The list of openings and each opening stand in the one column of the other pages.
- A skill has the colours of its place in the guide. A question opens in place, below its line.
- A bar with 'Save the guide' stays at the lower edge while the guide is longer than the window.

### The pages of a candidate

Slice 14 built them. ![The consent page, the window that ends an interview, and the list of candidates](docs/design/candidate.png)

- A candidate has no account, so the bar holds only the name 'Dvara' as plain text. There is no menu and no link that leads away.
- The start page and the consent page are white sheets in the one column. Each part of the consent has its own sheet with one title.
- One main button on each page: 'Go on', 'I agree', 'Start'. To say no is a light button at the end of each page, and it asks once more in the same place. It is not red, because a no is fine.
- In the room the window of 'End interview' holds the no as well.
- The list of candidates has one line of facts under each label. 'Change' opens the fields below the line, in the same sheet.

### Question card

- At least 356 px high. The head shows the skill at the left and the number of the question at the right.
- The question comes first, then the own answer, sentence by sentence.
- **Tabs:** 46 px high, 97, 94 and 91% as wide as the card. They show only a name. The done tab has a check mark and the word 'done'.
- **Wash:** the deep colour rises from the lower edge while the person speaks. A blue-grey comes from the upper edge while the interviewer speaks. It rises fast and falls slowly, so it follows the voice and does not flicker.
- **Follow-up:** the first question gets smaller (14.5 px, `soft`). Only the sentence that the follow-up is about stays. The new question comes on a white slip over the lower part of the card.
- **State line:** words at the left of the buttons say who speaks, for example 'Your turn. Speak.' The wash is never the only sign. The same place shows the countdown.
- **Room by voice:** the field stays, because spoken and typed words stand in the same text. The main button is 'Answer now' while the interviewer speaks and 'I am done' after that. 'Type instead' and 'Speak instead' change the way at any time. [Picture](docs/design/voice-room.png)

### Skill card

- The head is 54 px high: name, five dots, 'n of 5'. The whole head is one button that opens and closes the card.
- 'Not asked' has no dots, only the words. A score of 0 has five empty dots and '0 of 5'.
- In a coding interview the last test results stand below the score of 'Code', in small text, also while the card is closed. When a test failed, the line starts with 'Your program is not right yet.' in medium weight.
- The open card holds a white sheet with two sides. The front shows the reason, the quotes and the question 'What did you leave out?'. The back shows what was missing, a better answer and one next step. 'Practise this card' comes with the drills.
- 'Turn the card back' stands at the top of the back side, because that side can be long.
- **A quote** is a button. It leads to its sentence in the text below, and the back button leads to the quote again.
- **A marked sentence** has the light colour of its skill and a solid line below it. A false claim has a dashed line and no colour. Words for screen readers say the same.
- **The depth of the answers** is one line of dots for each question, on three levels and 'No answer'. All of it is `main`: the place shows the level, not a colour. The same facts stand in a table that opens below.
- [Picture of the built page](docs/design/report-page.png)
- After a turn the focus moves to the button on the visible side. The hidden side cannot take the focus.

### Buttons

- One main button on a page. All others are light.
- 44 px high or more. A press makes the button a little smaller (0.97). A hover changes only the colour, and only with a mouse.
- Focus ring: 2 px `main`, 3 px away from the button.

### Fields

- White, with a border of 1 px in the colour `field` and a label above. An error is a sentence below the field in `alert`. It says what to do.
- On a phone the text in a field is 16 px. Safari on the iPhone zooms into fields with smaller text.

### Motion

| What | Time | Curve |
|---|---|---|
| Press of a button | 150 ms | `ease-out` |
| New sentence, comes up 6 px | 420 ms | `ease-out` |
| First question gets smaller | 400 ms | `ease-out` |
| Slip with the follow-up | 620 ms | `cubic-bezier(0.2, 0, 0, 1)` |
| Skill card opens | 380 ms | `cubic-bezier(0.2, 0, 0, 1)` |
| Card turns | 560 ms, focus after 320 ms | `cubic-bezier(0.2, 0, 0, 1)` |

- One movement at a time. Nothing moves when a page scrolls.
- With less motion in the system settings, every change happens at once and the wash does not move.

## Do's and Don'ts

### Do

- Put the words before the number.
- Keep the colour of a skill the same on every page.
- Check each page at 320, 375, 768 and 1280 px, with the keyboard only, and with less motion.
- Look at the page next to the pictures above before you open a pull request.

### Don't

- Do not use green for good or red for bad.
- Do not add a second accent colour, a dark area or a picture as decoration.
- Do not use signs, orbs, badges or coloured left borders.
- Do not center long text.
- Do not show during an interview if an answer is right or wrong.
