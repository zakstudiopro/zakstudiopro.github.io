/* Voice Duel — the lines.
   Each line is one breath of copy a voice artist would actually be handed:
   a trailer, an ad, a documentary, a phone line, a luxury spot. Written for
   the studio, not borrowed: a famous slogan belongs to the brand that paid
   for it.

   `target` is how long the line should take, in seconds, read the way the
   studio would read it. Pace is judged against it, per language, because an
   Arabic line and its English twin do not take the same time. */

export const LINES = [
  {
    id: 'world',
    tag: { en: 'Trailer', ar: 'تريلر' },
    target: { en: 5.0, ar: 4.2 },
    en: 'In a world that never listens, one voice will be heard.',
    ar: 'في دنيا مش بتسمع، صوت واحد هيتسمع.',
  },
  {
    id: 'city',
    tag: { en: 'Ad', ar: 'إعلان' },
    target: { en: 3.8, ar: 3.6 },
    en: 'Every morning the city wakes up and starts again.',
    ar: 'كل صباح المدينة بتصحى وتبدأ من الأول.',
  },
  {
    id: 'river',
    tag: { en: 'Documentary', ar: 'وثائقي' },
    target: { en: 5.2, ar: 4.6 },
    en: 'For three hundred years the river carried everything we built.',
    ar: 'تلات مية سنة والنهر شايل كل حاجة بنيناها.',
  },
  {
    id: 'calling',
    tag: { en: 'Phone line', ar: 'خط تليفون' },
    target: { en: 4.2, ar: 3.6 },
    en: 'Thank you for calling. Your call is important to us.',
    ar: 'شكرًا لاتصالك. مكالمتك مهمة عندنا.',
  },
  {
    id: 'slowly',
    tag: { en: 'Luxury', ar: 'إعلان فخم' },
    target: { en: 4.6, ar: 4.0 },
    en: 'Some things are not made quickly. This is one of them.',
    ar: 'في حاجات مش بتتعمل بسرعة. دي واحدة منهم.',
  },
];

export const byId = (id) => LINES.find((l) => l.id === id) || null;
