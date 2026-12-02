# -*- coding: utf-8 -*-
"""向 vocab-vscode 的 data/app.db 写入 20 篇原创雅思风格阅读（中等偏上难度）。

说明：官方 Cambridge IELTS 真题受版权保护，无法转载。以下均为原创学术英语短文，
话题覆盖雅思常考的 历史 / 科学 / 心理 / 环境 / 科技 / 人类学 / 经济 等领域，
用词与句式面向 Band 7-8，适合做词汇与阅读训练。
"""
import os, sqlite3
from datetime import datetime

import db as dbm

ARTICLES = [
{
"title": "The Rediscovery of Roman Concrete",
"filename": "ielts-01-roman-concrete.md",
"text": """For nearly two millennia, the concrete used by Roman engineers remained unrivalled in durability. Structures such as the Pantheon and the harbours of Pozzuoli have withstood erosion, earthquake and tide longer than almost any modern equivalent. Yet the precise recipe behind this resilience was lost when the Western Roman Empire collapsed, and for centuries builders assumed that Roman concrete was merely a crude precursor to the Portland cement that dominates construction today.

Recent research has overturned that assumption. The secret, it appears, lies not in the lime but in a volcanic ash known as pozzolana, which Romans mixed with lime and seawater. When submerged, this blend slowly crystallised into a mineral structure remarkably similar to the toughest components of modern concrete. Even more surprising, scientists at the University of Utah discovered that the material possesses a self-healing property: when cracks form, lime deposits within the concrete react with water to seal them.

This finding has profound implications. The production of Portland cement is responsible for roughly eight percent of global carbon dioxide emissions, because its manufacture requires heating limestone to extreme temperatures. Roman-style concrete, by contrast, can be produced at much lower temperatures and actually absorbs some atmospheric carbon as it ages. Several startups are now attempting to commercialise the ancient method, though replicating the precise chemistry of pozzolana has proven difficult.

Critics caution that the Roman formula is not a panacea. It cures far more slowly than modern cement, making it unsuitable for projects that demand rapid strength. Moreover, the volcanic ash on which it depends is geographically limited. Nevertheless, as the construction industry faces mounting pressure to decarbonise, the rediscovery of a two-thousand-year-old technology offers a humbling reminder that innovation sometimes means looking backward rather than forward.""",
},
{
"title": "The Psychology of Choice",
"filename": "ielts-02-psychology-of-choice.md",
"text": """When supermarkets offer fifty varieties of jam, we might expect shoppers to celebrate their freedom. In practice, the opposite occurs. Psychologist Barry Schwartz famously argued that an abundance of options often produces paralysis rather than satisfaction, a phenomenon he termed the paradox of choice. Faced with too many possibilities, people hesitate, regret their decisions, and ultimately feel less happy with whatever they select.

Experimental evidence supports this counter-intuitive claim. In one study, a tasting table offering six jams attracted more customers and generated more sales than an identical table offering twenty-four. The larger assortment looked appealing at first glance, but the cognitive burden of comparison discouraged commitment. Subsequent research has qualified Schwartz's conclusions, suggesting that the effect is strongest among individuals who are anxious about making the wrong decision, yet the underlying pattern remains robust.

Why should choice become a burden? One explanation invokes opportunity cost. Every option we select silently negates the alternatives, and the more alternatives exist, the more we mentally tally what we have sacrificed. Another factor is expectation: a wide array of options raises the bar for an ideal outcome, so even a good choice feels disappointing by comparison. A third concerns responsibility, because when everything is possible, failure to choose well feels like a personal failing.

Designers and policymakers have begun to apply these insights. Instead of overwhelming users with settings, well-designed software defaults to sensible choices and reveals complexity only on demand. Healthcare systems present a small number of clearly described treatment options rather than exhaustive menus. The lesson is not that choice is harmful, but that its value follows a curve: liberating up to a point, then corrosive beyond it.""",
},
{
"title": "Coral Reefs Under Pressure",
"filename": "ielts-03-coral-reefs.md",
"text": """Coral reefs occupy less than one percent of the ocean floor, yet they shelter roughly a quarter of all marine species. These ecosystems are built by tiny animals called polyps, which secrete calcium carbonate skeletons and live in symbiosis with algae known as zooxanthellae. The algae provide the coral with much of its energy through photosynthesis, and in return receive shelter and nutrients. This partnership gives reefs both their structural foundation and their vivid colour.

That partnership is also their vulnerability. When seawater warms beyond a threshold, the algae are expelled, leaving the coral bleached and pale. Bleaching is not immediately fatal, but if high temperatures persist, the coral starves. Mass bleaching events, once rare, have become recurrent across the Great Barrier Reef and elsewhere, driven by anthropogenic climate change. Simultaneously, the ocean absorbs carbon dioxide, lowering its pH and making it harder for polyps to form their skeletons, a process termed ocean acidification.

The consequences extend far beyond the reefs themselves. Hundreds of millions of people depend on reef fisheries for protein, and reefs dissipate wave energy that would otherwise batter coastlines during storms. Their loss therefore threatens food security and increases exposure to flooding. Tourism, too, which sustains many island economies, collapses when reefs die.

Efforts to protect reefs range from establishing marine reserves to more controversial interventions such as assisted evolution, in which scientists breed corals tolerant of heat. Some researchers propose seeding reefs with genetically selected strains, though critics warn that such tinkering may have unforeseen ecological costs. Ultimately, most scientists agree, no local intervention can substitute for the global reduction of greenhouse gas emissions, which remains the only durable defence against the forces now reshaping the ocean.""",
},
{
"title": "The Silk Road Reconsidered",
"filename": "ielts-04-silk-road.md",
"text": """The phrase Silk Road conjures images of camel caravans crossing deserts laden with bolts of Chinese silk. Yet historians increasingly argue that this romantic picture obscures a more complex reality. The overland routes were never a single highway but a shifting web of paths, and trade in silk was only one strand among many.

What moved along these routes was as much intangible as material. Buddhism travelled from India into China, transforming art and philosophy along the way. papermaking migrated westward, reaching the Islamic world and then Europe centuries before the printing press. Crops such as grapes, alfalfa and walnuts spread in both directions, reshaping agriculture on every continent they touched. The exchange of techniques, from metallurgy to glassmaking, may have mattered more to ordinary life than the luxury goods that fill museum displays.

The roads also depended on political stability. Under the Han and Tang dynasties, and later under the Mongol Empire, relatively secure corridors allowed merchants, pilgrims and diplomats to traverse Eurasia. When central authority fragmented, the routes contracted and maritime trade gained prominence. The rise of sea routes after the fifteenth century did not so much end the Silk Road as shift its centre of gravity.

Modern scholars caution against treating the Silk Road as a purely harmonious exchange. It was also a conduit for disease, most notoriously the plague that devastated fourteenth-century Eurasia. And the romantic framing of East-West commerce can mask the coercion and extraction that accompanied imperial expansion. Viewed honestly, the Silk Road was less a golden age of peaceful trade than a protracted, messy negotiation among cultures separated by immense distance but bound by necessity.""",
},
{
"title": "Bilingual Brains",
"filename": "ielts-05-bilingual-brains.md",
"text": """For much of the twentieth century, raising a child bilingually was discouraged in many countries, on the assumption that two languages would confuse the developing mind. Contemporary neuroscience has thoroughly overturned that fear. Far from impairing cognition, early bilingualism appears to sculpt the brain in ways that yield measurable advantages.

The most obvious benefit is metalinguistic awareness: bilingual children grasp earlier that words are arbitrary symbols rather than intrinsic properties of objects. This insight supports reading acquisition and grammatical reasoning. More strikingly, bilinguals consistently outperform monolinguals on tasks requiring selective attention and cognitive flexibility, abilities grouped under the label executive function. Because both languages are always active in the bilingual brain, the speaker must continuously inhibit one to use the other, and this constant mental workout strengthens the underlying control systems.

Perhaps the most tantalising finding concerns ageing. Several longitudinal studies report that bilingualism delays the onset of dementia symptoms by an average of four to five years, even when education and health are accounted for. The proposed mechanism is cognitive reserve: a more efficiently wired brain tolerates greater pathological damage before functioning declines.

These benefits come with caveats. The advantages are largest when both languages are used regularly, and they diminish if one atrophies through disuse. Moreover, bilingualism does not raise general intelligence, and bilingual children often have smaller vocabularies in each individual language than monolingual peers, though their total vocabulary across languages is comparable. Nevertheless, the broad consensus is clear: growing up with two languages is an asset, not a liability, and the earlier the exposure, the deeper the imprint.""",
},
{
"title": "Microplastics in the Food Chain",
"filename": "ielts-06-microplastics.md",
"text": """Microplastics, fragments smaller than five millimetres, have become one of the most pervasive pollutants on the planet. They originate from the breakdown of larger plastics, the shedding of synthetic textiles, and the microbeads once common in cosmetics. Their size makes them nearly impossible to filter out of water systems, and they have been detected from the summit of Everest to the depths of the Marianas Trench.

The concern is not merely aesthetic. Microplastics are ingested by plankton, the foundation of marine food webs, and from there ascend through fish, seabirds and mammals. Laboratory studies show that particles can lodge in tissues, provoke inflammation, and carry adsorbed toxins such as persistent organic pollutants into organisms that would not otherwise encounter them. Whether these effects translate into significant harm for humans who consume seafood remains actively debated.

Part of the difficulty is measurement. Detecting and quantifying microplastics in biological samples requires distinguishing them from natural particles, and standards for doing so are still emerging. Early estimates of human ingestion, often expressed as a credit card's weight of plastic per week, rest on assumptions that subsequent research has refined downward. Caution is therefore warranted before drawing alarmist conclusions.

Nonetheless, the precautionary principle argues for reducing inputs at the source. Wastewater treatment plants can capture a substantial fraction of fibres, and bans on unnecessary single-use plastics curb generation. Some innovators propose enzymatic or bacterial breakdown of polymers, though such solutions are far from deployment at scale. What is certain is that microplastics will persist in the environment for centuries, and the choices made in the next decade will determine whether their accumulation plateaus or accelerates.""",
},
{
"title": "The Mechanics of Sleep",
"filename": "ielts-07-mechanics-of-sleep.md",
"text": """Sleep was long regarded as a passive state, a mere switch-off of the waking brain. Modern physiology tells a different story. Far from idle, the sleeping brain cycles through distinct stages roughly every ninety minutes, each serving specialised functions that are essential to survival.

The cycle begins with light non-rapid-eye-movement sleep, descends into deep slow-wave sleep, and culminates in REM sleep, when dreaming is most vivid. Deep sleep is when the body repairs tissue and consolidates certain kinds of memory, while REM appears critical for emotional regulation and the integration of complex learning. Deprive someone of REM specifically, and mood and cognitive flexibility deteriorate within days.

One of the most consequential discoveries of recent decades is the glymphatic system. During deep sleep, channels in the brain open to flush out metabolic waste, including proteins whose accumulation is associated with neurodegenerative disease. This has reframed sleep not as a luxury but as active maintenance, a nightly cleansing without which the brain gradually poisons itself.

Cultural attitudes, however, have lagged behind the science. The industrial era rewarded wakefulness and treated rest as lost productivity, a bias reinforced by caffeine and electric light. Epidemiological studies now link chronic short sleep to obesity, impaired immunity and cardiovascular disease. As researchers map the mechanics of slumber in ever finer detail, the ancient prescription of a full night's rest gains the weight of hard evidence, and the stigma attached to sleep is slowly giving way to respect for its necessity.""",
},
{
"title": "Volcanoes as Climate Drivers",
"filename": "ielts-08-volcanoes-climate.md",
"text": """Volcanoes are usually imagined as local catastrophes, burying towns and darkening nearby skies. On longer timescales, however, eruptions are among the most powerful natural influences on global climate. When a sufficiently large volcano injects sulphur dioxide into the stratosphere, the gas forms aerosols that reflect sunlight for months or years, cooling the planet measurably.

The most famous example is the 1815 eruption of Tambora in Indonesia, which produced the following year's "year without a summer" across the Northern Hemisphere, with frosts in June and widespread crop failure. Smaller eruptions, though less dramatic, recur often enough to leave a detectable imprint on temperature records. In the pre-industrial past, volcanic forcing was a dominant driver of short-term climate variability, occasionally tipping vulnerable societies into famine.

Paradoxically, the same aerosols that cool the surface can warm the stratosphere, altering atmospheric circulation in ways that are still being untangled. Some researchers have even proposed deliberate stratospheric aerosol injection as a means of counteracting global warming, a notion termed solar geoengineering. Critics warn that such intervention could disrupt rainfall patterns and that the political risks of unilateral deployment are profound.

Volcanoes also remind us of a deeper point about climate. The Earth's temperature is the net result of many competing forces, only one of which is human activity. Understanding natural drivers does not diminish the urgency of reducing emissions; rather, it sharpens our ability to distinguish the human signal from the background noise of a restless planet.""",
},
{
"title": "The Origins of Writing",
"filename": "ielts-09-origins-of-writing.md",
"text": """Writing is so central to modern life that its absence seems inconceivable, yet for the vast majority of human existence it did not exist. The earliest unambiguous systems arose independently in Mesopotamia, Egypt, China and Mesoamerica, each emerging not from a love of literature but from the prosaic need to keep records.

In Sumer, around five thousand years ago, tokens of clay represented commodities such as grain and livestock. Over time, the tokens were impressed onto tablets and ultimately replaced by signs that stood for the words themselves. What began as accounting gradually expanded into law, literature and administration. Similar trajectories appear in other early civilisations, suggesting that complexity of economy, not a sudden spark of genius, was the catalyst.

The consequences were revolutionary. Writing allowed knowledge to be stored outside the human mind and transmitted across generations without distortion. It enabled large, hierarchical states to coordinate activity at a scale impossible for oral societies. Yet it also introduced new forms of control, as those who held literacy held power, and the written word could be used to fix laws and taxes in ways the powerless could not easily contest.

The spread of writing was gradual. Alphabets, which represent sounds rather than whole words, dramatically lowered the cost of literacy, and their diffusion through trade and conquest eventually made mass literacy conceivable. Today, as oral traditions persist alongside digital text, we are reminded that writing, for all its transformative power, remains only one of several ways humanity has devised to remember.""",
},
{
"title": "Urban Green Spaces and Wellbeing",
"filename": "ielts-10-urban-green.md",
"text": """As cities swell, the concrete that houses their inhabitants tends to displace the greenery that sustains them. A growing body of research, however, suggests that parks, street trees and gardens are not luxuries but necessities for urban health. Exposure to green space correlates with lower rates of depression, faster recovery from illness, and improved cognitive performance in children.

The mechanisms are several. Trees filter air pollutants and moderate the urban heat island effect, which can be especially severe in dense neighbourhoods. Green spaces invite physical activity and social interaction, both protective against chronic disease. Even passive viewing of nature, studies show, restores directed attention fatigued by the demands of city life, a process psychologists call attention restoration.

Equity compounds the benefit. Because affluent districts typically enjoy more greenery, disadvantaged communities often bear both the heat and the stress of concrete surroundings. Cities that have prioritised park access for all residents report measurable gains in public health, suggesting that green infrastructure is also a tool of social justice.

Not every green intervention is equal. A sparsely planted median offers little compared with a mature woodland, and poorly maintained spaces can become sources of crime or fear. The most successful projects combine ecological design with genuine community stewardship, ensuring that the spaces serve those who live nearest. In an age of rapid urbanisation, the evidence is clear that the character of a city is written not only in its buildings but in the living things it chooses to keep.""",
},
{
"title": "The Economics of Renewable Storage",
"filename": "ielts-11-renewable-storage.md",
"text": """The rapid fall in the cost of solar and wind power has transformed the energy landscape, but it has exposed a stubborn weakness: these sources produce electricity only when the sun shines or the wind blows. Balancing supply with demand therefore depends on storage, and storage has become the decisive frontier of the energy transition.

Several technologies compete. Lithium-ion batteries, familiar from consumer electronics, dominate short-term storage because their costs have plummeted. For longer durations, alternatives such as flow batteries, compressed air and pumped hydro offer promise, though each faces economic or geographic constraints. Hydrogen, produced by splitting water with surplus renewable electricity, could store energy for months, but its conversion losses remain substantial.

The economics are delicate. A storage system earns money by buying power when it is cheap and selling when it is dear, a margin that widens as renewables proliferate and prices swing. Yet without supportive policy, the up-front capital can be prohibitive, and grid operators must also be incentivised to value the stability that storage provides.

Some analysts argue that overemphasising storage distracts from cheaper solutions such as demand flexibility and expanded transmission, which move electricity across regions and times. Others contend that storage is indispensable for a fully renewable grid. The realistic answer is that all three will be needed. What is certain is that the country that solves the storage puzzle at scale will command a decisive advantage in the energy economy of the coming century.""",
},
{
"title": "Memory and the Brain",
"filename": "ielts-12-memory-brain.md",
"text": """Memory is not a single faculty but a family of systems, each with its own logic. Short-term memory holds a handful of items for seconds, whereas long-term memory can preserve experiences for a lifetime. Within long-term memory, the distinction between declarative knowledge, such as facts and events, and procedural skill, such as riding a bicycle, reflects separable brain circuits.

Formation and retrieval are active reconstructions rather than passive playback. Each time a memory is recalled, it becomes vulnerable to alteration, a property that explains why eyewitness testimony is far less reliable than jurors assume. Emotionally charged events are encoded more durably, a survival adaptation that can nonetheless produce intrusive recollections in trauma.

Ageing brings predictable changes. The ability to form new declarative memories often declines while older, deeply entrenched knowledge remains intact, a pattern familiar to anyone who has watched an elderly relative forget a name yet recite poetry learned in youth. Neurodegenerative diseases represent an extreme of this process, and the search for interventions that slow decline is among the most urgent in medicine.

Perhaps the most reassuring finding is that memory is malleable throughout life. Sleep, exercise and retrieval practice all strengthen retention, while stress and sleep deprivation impair it. Understanding memory as a process rather than a repository changes how we learn, how we teach, and how we treat those whose minds begin to falter.""",
},
{
"title": "The Industrial Revolution Reassessed",
"filename": "ielts-13-industrial-revolution.md",
"text": """The Industrial Revolution is often narrated as a triumphant leap from cottage to factory, powered by steam and ingenuity. This account is not wrong, but it is incomplete. The transition unfolded over generations rather than years, and its roots lay as much in agriculture and institutions as in machinery.

Britain's lead is partly explained by its Agricultural Revolution, which raised yields and freed labour for factories, and by stable property rights that encouraged investment. Coal, abundant and accessible, supplied the energy that wood could not, and a growing empire provided both markets and raw materials. Technological inventions such as the spinning jenny and the steam engine captured the imagination, but they diffused slowly and unevenly.

The human cost was considerable. Hours were long, wages often meagre, and cities grew faster than sanitation could cope, breeding disease and crowding. Child labour was widespread, and the displacement of artisans created a precarious working class whose hardships fuelled new political movements. The material gains that seem obvious in retrospect were experienced by contemporaries as disruption as much as progress.

Modern reassessment also credits regions and peoples long left out of the story. Belgium, the United States and later Japan industrialised on distinct paths, and the global circulation of knowledge and labour shaped each. The Industrial Revolution, in short, was less a British event than the first chapter of a worldwide transformation whose consequences we still inhabit.""",
},
{
"title": "Space Debris: A Growing Hazard",
"filename": "ielts-14-space-debris.md",
"text": """Orbit, once an empty frontier, is becoming crowded. More than thirty thousand tracked objects larger than a softball now circle the Earth, and millions of smaller fragments accompany them. Collectively termed space debris, they travel at speeds of several kilometres per second, fast enough that a stray bolt could puncture a satellite.

The hazard stems from decades of launches, defunct satellites and fragmentation events. A single collision produces a cloud of shrapnel, which can trigger further collisions in a chain reaction theorised as the Kessler syndrome, in which low Earth orbit becomes so littered as to be unusable. Already, operators manoeuvre spacecraft to avoid predicted conjunctions with debris.

Mitigation has entered policy. New satellites are designed to deorbit at end of life, and international guidelines discourage deliberate destruction. More ambitiously, several ventures propose active removal, using nets, harpoons or drag sails to pull defunct objects down into the atmosphere where they burn. Such missions are technically demanding and, so far, demonstrated only at small scale.

The difficulty is collective action. Debris in orbit belongs to no one and threatens everyone, yet the cost of cleaning it falls on those who act while the benefit is shared. Without coordinated regulation, the incentive is to free-ride, accelerating the very problem all wish to avoid. Space debris is thus less a technological puzzle than a test of whether humanity can manage a shared commons beyond the atmosphere.""",
},
{
"title": "The Anthropology of Gift Exchange",
"filename": "ielts-15-gift-exchange.md",
"text": """In market economies, exchange is governed by price, but in many societies gifts perform work that money cannot. The anthropologist Marcel Mauss observed that gift exchange is never free; it creates obligations to give, to receive and to reciprocate, binding individuals and groups into durable relationships.

Among the Maori of New Zealand, the haka and the taonga, treasured objects, circulate in ways that encode history and alliance. In the Pacific, the kula ring links islands through the ceremonial exchange of shell valuables, sustaining peaceful contact across open water. These systems are not primitive economies waiting to become markets; they are sophisticated institutions that prioritise social cohesion over accumulation.

Gifts also reveal hierarchy and obligation. A lavish present may constrain the recipient, and refusal can be a grave insult. Modern birthday and wedding rituals, though seemingly voluntary, retain these coercive undercurrents, which is why the wrong gift can wound more than the right one heals. Even in commercial societies, the expectation of reciprocity shapes networking, hospitality and diplomacy.

Studying gift exchange therefore illuminates a truth easy to forget in transactional times: humans are social creatures whose bonds are maintained as much through what they give as through what they buy. The gift is not the opposite of the market but one of its oldest rivals, and in many contexts the more powerful of the two.""",
},
{
"title": "Genetically Modified Crops: The Debate",
"filename": "ielts-16-gm-crops.md",
"text": """Few agricultural technologies have provoked as much contention as genetically modified crops. Their proponents point to tangible gains: varieties engineered to resist pests reduce pesticide use, others tolerate drought or salt, and some are enriched with nutrients absent from staple diets. In parts of the developing world, such crops have raised yields and incomes.

Their critics are not easily dismissed. Concerns range from the ecological, such as the risk that modified genes escape into wild relatives, to the economic, such as the concentration of seed ownership in a handful of corporations. The precautionary argument holds that long-term effects on health and ecosystem are insufficiently understood to justify rapid adoption.

The scientific consensus on direct human health risk is reassuring: approved GM crops have not been shown to be unsafe to eat. The ecological verdict is more nuanced, depending on the trait, the local environment and the management regime. Herbicide-tolerant crops, for instance, have in some regions encouraged heavier herbicide use, undercutting the environmental case.

What the debate exposes is a clash of values as much as evidence. Trust in institutions, attitudes toward nature, and the weight given to corporate power all shape opinion. A pragmatic path treats each crop on its merits, strengthens independent regulation, and preserves the farmer's right to choose. Blanket bans and blanket endorsements alike sacrifice nuance for slogans, and the people who most depend on agriculture deserve better than either.""",
},
{
"title": "Deep-Sea Ecosystems",
"filename": "ielts-17-deep-sea.md",
"text": """The deep ocean, dark and cold, was once assumed to be a barren desert. Exploration has revealed the opposite: a profusion of life adapted to crushing pressure and perpetual night. Hydrothermal vents, where superheated water rich in minerals escapes from the seafloor, host communities that derive energy not from the sun but from chemicals, through bacteria that oxidise hydrogen sulphide.

These ecosystems overturn a foundational assumption of biology. Most life depends on photosynthesis, but vent communities subsist on chemosynthesis, decoupling the web of life from sunlight entirely. Giant tube worms, blind crustaceans and miniature clams thrive where no plant could, sustained by microbial partners living within their tissues.

The deep sea also serves as a vast carbon sink, locking away organic matter that drifts down from above, and it harbours genetic resources of potential medical value. Yet it is increasingly threatened. Bottom trawling scrapes habitats that have stood for centuries, and manganese nodule mining, though still limited, risks erasing communities we have barely catalogued.

Because the deep is remote and poorly observed, governance lags behind exploitation. International agreements are only now extending protection to the high seas. The challenge is to learn enough, quickly enough, to safeguard these systems before they are damaged beyond recovery, a race in which ignorance is less an excuse than a liability.""",
},
{
"title": "The Philosophy of Time",
"filename": "ielts-18-philosophy-time.md",
"text": """Time is the most familiar of mysteries. We measure it precisely, yet struggle to say what it is. Is it a substance that flows, a dimension in which events are arranged, or merely a human way of sequencing change? Philosophers and physicists offer answers that sometimes diverge sharply.

In everyday thought, time moves from past through present into future, and the present is special as the seat of reality. Modern physics complicates this intuition. In relativity, there is no universal now; simultaneity depends on the observer's motion, and past, present and future are equally real in a four-dimensional spacetime. What we call the flow of time may be a feature of consciousness rather than the universe.

Another puzzle is asymmetry. The laws of physics work the same backwards and forwards, yet we remember the past and not the future, and broken eggs do not reassemble. This arrow of time is commonly linked to entropy, the tendency of systems to become more disordered, but why the early universe began in such a low-entropy state remains an open question.

These abstruse debates are not merely academic. Our conception of time shapes how we plan, mourn and value the future, and it underlies the ethics of decisions whose consequences extend across generations. To think clearly about time is, in a sense, to think clearly about what it means to act at all.""",
},
{
"title": "Artificial Intelligence in Medicine",
"filename": "ielts-19-ai-medicine.md",
"text": """Artificial intelligence has moved from research curiosity to clinical contender with remarkable speed. Trained on vast repositories of images and records, algorithms now match or surpass specialists in detecting certain cancers from scans, and they flag subtle patterns in data that overwhelm human attention. Proponents foresee a democratisation of expertise, bringing diagnostic skill to regions scarce in doctors.

The promise is real but qualified. An algorithm is only as good as the data that shaped it, and biased or unrepresentative training sets can encode and amplify existing disparities. A model trained predominantly on one population may perform poorly on another, and the opacity of deep learning makes it difficult to explain why a given diagnosis was reached, a serious obstacle where accountability matters.

Integration into practice raises further questions. Physicians may over-rely on a confident machine or, conversely, ignore a correct warning. Liability when an algorithm errs remains legally unsettled, and the patient's relationship with a human healer is not readily replaced by a screen. The most prudent deployments treat AI as a second reader or decision aid, augmenting rather than supplanting clinical judgement.

Looking ahead, the decisive issue is governance. Transparent validation, independent audit and equitable access will determine whether medical AI narrows gaps in care or widens them. Used wisely, it could extend the reach of medicine; used carelessly, it could quietly entrench the very inequalities it promises to dissolve.""",
},
{
"title": "The History of Tea",
"filename": "ielts-20-history-of-tea.md",
"text": """Few beverages have shaped history as thoroughly as tea. Domesticated in south-west China, where it was valued for medicinal properties, tea spread across Asia along trade and pilgrimage routes. By the Tang dynasty it was a national drink in China, celebrated in the first monograph devoted to it and embedded in ritual.

Tea's global career began with empire. Portuguese and Dutch traders carried it to Europe, where it became fashionable among the wealthy, and the British East India Company turned it into a commodity of imperial scale. The thirst for tea reshaped agriculture in Asia, fuelled smuggling and taxation that stoked political unrest, and entangled the trade with opium in conflicts that opened China to foreign pressure.

Cultivation accompanied consumption. From China, tea plants travelled to India and Ceylon under colonial management, establishing estates whose legacies of labour and landscape endure. Rituals evolved too: the Japanese tea ceremony distilled preparation into contemplative art, while British afternoon tea codified a social institution of class and etiquette.

Today tea is the second most consumed drink after water, produced by millions of smallholders. Its history is a reminder that even the most ordinary pleasures are woven from trade, power and migration, and that a cup in the hand carries within it the long echo of empires.""",
},
]

def main():
    conn = dbm.connect()
    conn.execute("PRAGMA foreign_keys = ON")
    now = datetime.now().isoformat(timespec="seconds")
    inserted = 0
    skipped = 0
    for a in ARTICLES:
        exists = conn.execute(
            "SELECT 1 FROM articles WHERE filename=?", (a["filename"],)
        ).fetchone()
        if exists:
            skipped += 1
            continue
        conn.execute(
            "INSERT INTO articles(title, filename, lang, text, source, created_at)"
            " VALUES (?,?, 'en', ?, 'ielts', ?)",
            (a["title"], a["filename"], a["text"], now),
        )
        inserted += 1
    conn.commit()
    total = conn.execute("SELECT COUNT(*) c FROM articles WHERE lang='en'").fetchone()["c"]
    print("inserted:", inserted, "skipped(dup):", skipped, "total_en_articles:", total)

if __name__ == "__main__":
    main()
