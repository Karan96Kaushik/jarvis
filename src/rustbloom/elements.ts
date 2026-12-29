// The world of Rustbloom: a drowned, dead city that the player grows back. Written for this game.
//   Name, emoji = recipe | another recipe        A name starting with * is a hidden extra.
// The four with no recipe are the starting elements. Run `npm run check` after editing.
const LIST = `
Rain 🌧️
Scrap 🔩
Spark ⚡
Spore 🦠

Rust 🟠 = Rain + Scrap
Neon 🚥 = Scrap + Spark
Moss 🟢 = Rain + Spore
Static 📺 = Rain + Spark
Lichen 🌿 = Scrap + Spore
Ember 🔥 = Spark + Spore
Puddle 💧 = Rain + Rain
Heap 🗑️ = Scrap + Scrap
Arc 🌩️ = Spark + Spark
Colony 🧫 = Spore + Spore

Shack 🛖 = Heap + Heap
Canal 🌊 = Puddle + Puddle
Soil 🟤 = Moss + Rust | Lichen + Rust
Wire ➰ = Neon + Scrap
Battery 🔋 = Arc + Scrap
Magnet 🧲 = Arc + Rust
Mist 🌫️ = Ember + Rain | Ember + Puddle
Smoke 💨 = Ember + Scrap | Ember + Heap
Redcap 🍄 = Rust + Spore | Rust + Colony
Glowcap 🔆 = Neon + Spore | Neon + Colony
Reflection 🪞 = Neon + Puddle
Newt 🦎 = Moss + Puddle
Rat 🐀 = Heap + Puddle
Magpie 🐦‍⬛ = Heap + Neon

Pipe 🚰 = Canal + Scrap
Raft 🛶 = Canal + Heap
Eel 🐍 = Arc + Canal
Signal 📶 = Static + Wire
Motor ⚙️ = Magnet + Wire
Sprout 🌱 = Rain + Soil
Glass 🥃 = Arc + Soil
Mycelium 🕸️ = Colony + Soil
Compost 🪱 = Redcap + Soil | Rat + Soil
Paint 🎨 = Rain + Redcap
Lantern 🏮 = Glowcap + Scrap
Kiln 🧱 = Ember + Shack
Tower 🏢 = Shack + Shack
Cat 🐈 = Rat + Shack
Drifter 🧍 = Rain + Shack
Smog 🏭 = Smoke + Smoke
Acid Rain ☣️ = Rain + Smoke
Storm ⛈️ = Mist + Static
Rust Beetle 🪲 = Lichen + Redcap

Tile 🟫 = Kiln + Soil
Street 🛣️ = Tile + Tile
Tea 🍵 = Kiln + Moss
Broth 🍲 = Glowcap + Kiln
Moth 🦋 = Lantern + Mist
Home 🏠 = Lantern + Shack
Reed 🌾 = Canal + Sprout
Vine 🍃 = Sprout + Wire
Tree 🌳 = Compost + Sprout
Filter 🧽 = Moss + Pipe
Clean Water 🚿 = Canal + Filter
Flood 🏚️ = Canal + Storm
Turbine 🌀 = Canal + Motor
Pump ⛲ = Motor + Pipe
Fan 🪭 = Motor + Smoke
Ferry ⛴️ = Motor + Raft
Lift 🛗 = Motor + Tower
Speaker 🔊 = Magnet + Signal
Radio 📻 = Battery + Signal
Drone 🛸 = Motor + Signal
Antenna 📡 = Tower + Wire
Lens 🔍 = Glass + Reflection
Screen 🖥️ = Glass + Neon
Chip 💾 = Glass + Wire
Umbrella ☂️ = Drifter + Rain
Mask 😷 = Drifter + Smog
Story 💬 = Drifter + Ember
Tattoo 🖋️ = Drifter + Paint
Crowd 👥 = Drifter + Drifter
Mechanic 🧑‍🔧 = Drifter + Scrap
Gardener 🧑‍🌾 = Drifter + Sprout
Houseboat 🚤 = Canal + Home | Raft + Shack

Circuit 🎛️ = Chip + Wire
Program 📟 = Chip + Signal
Camera 📷 = Lens + Signal
Billboard 🪧 = Screen + Tower
Power Grid 🔌 = Turbine + Wire
Lightning Rod 🗼 = Antenna + Storm
Satellite 🛰️ = Antenna + Drone
Root Network 🫚 = Mycelium + Signal
Sunbeam 🌤️ = Fan + Smog
Greenhouse 🏡 = Glass + Sprout
Neon Fish 🐠 = Clean Water + Neon | Clean Water + Eel
Heron 🪶 = Clean Water + Reed
Grove 🌲 = Tree + Tree
Treetop Flat 🪜 = Tower + Tree
Skybridge 🌉 = Street + Tower
Tram 🚋 = Motor + Street
Mural 🖼️ = Paint + Street
Courier 📦 = Drifter + Street
Busker 🎸 = Drifter + Speaker
Pirate Station 🎙️ = Drifter + Radio
Investigator 🕵️ = Camera + Drifter
Bassline 🎚️ = Motor + Speaker
Birdsong 🎶 = Magpie + Radio
Clockwork Magpie 🗝️ = Magpie + Motor
Lantern Festival 🎉 = Crowd + Lantern
Medicine 💊 = Broth + Lichen
Clinic 🏥 = Medicine + Shack
Neighbourhood 🏘️ = Home + Home

Robot 🤖 = Circuit + Motor
Glitch 👾 = Program + Static
Hacker 🧑‍💻 = Drifter + Program
Bicycle 🚲 = Courier + Scrap
Hoverbike 🏍️ = Bicycle + Magnet
Market 🏪 = Crowd + Street
Noodle Bar 🍜 = Kiln + Market
Fruit 🍑 = Greenhouse + Moth
Jam 🫙 = Fruit + Kiln
Pollen Drone 🐝 = Drone + Fruit
Orchard 🍐 = Gardener + Greenhouse
Rooftop Garden 🪴 = Gardener + Tower
Rainbow 🌈 = Rain + Sunbeam
Solar Leaf 🍀 = Chip + Sunbeam
Meadow 🌷 = Soil + Sunbeam
Morning 🌅 = Sunbeam + Tower
Fox 🦊 = Cat + Grove
Skyrocket 🎆 = Ember + Lantern Festival
Neon Mural 🌃 = Mural + Neon
School 🏫 = Neighbourhood + Story

Virus 🐛 = Glitch + Spore
Ghost Signal 👻 = Glitch + Mist
Blackout 🌑 = Glitch + Power Grid
Oracle 🔮 = Program + Root Network
Wildflower 🌼 = Meadow + Sprout
Hope 🕊️ = Neighbourhood + Sunbeam
Legend 📜 = Ghost Signal + Story
Stars ✨ = Blackout + Tower
Telescope 🔭 = Lens + Stars
Star Map 🗺️ = Screen + Stars
Dream 💭 = Drifter + Stars
Memory 🧠 = Chip + Dream
Library 📚 = Memory + Tower
Waking Robot 💡 = Memory + Robot
Rustbloom 🌺 = Hope + Rust

*Umbrella Cat 🐱 = Cat + Umbrella
*Midnight Snack 🧀 = Noodle Bar + Rat
*Dancing Robot 🕺 = Bassline + Robot
`;

export type Element = { name: string; glyph: string; hidden: boolean; recipes: string[][] };
const idOf = (name: string) => name.trim().toLowerCase();

export const ELEMENTS: Record<string, Element> = Object.fromEntries(LIST.split('\n').filter((l) => l.trim()).map((l) => {
  const [head, made] = l.split(' = '), cut = head.trim().lastIndexOf(' ');
  const name = head.slice(0, cut).replace('*', '');
  return [idOf(name), {
    name, glyph: head.slice(cut + 1).trim(), hidden: head.startsWith('*'),
    recipes: made ? made.split(' | ').map((r) => r.split(' + ').map(idOf)) : [],
  }];
}));
