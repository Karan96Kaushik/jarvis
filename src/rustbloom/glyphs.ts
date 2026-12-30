// Emoji stand-ins, so no artwork from the original game is used. Drawings in icons.tsx are used first. Format: element=emoji, comma separated.
const LIST = `
air=💨,earth=🌍,fire=🔥,water=💧,dust=🌫️,energy=⚡,lava=🌋,mud=🟤,pressure=🗜️,rain=🌧️,sea=🌊,steam=♨️,atmosphere=🌐,brick=🧱,cloud=☁️,
earthquake=🫨,flood=🌊🏠,geyser=⛲♨️,granite=🪨,gunpowder=🧨,obsidian=⬛,ocean=🌊🌊,plant=🌱,salt=🧂,stone=🪨,volcano=🌋,wind=🌬️,
algae=🦠🌿,ash=🌑,coal=⚫,cotton=☁️🌱,eruption=🌋💥,explosion=💥,fog=🌫️,garden=🏡🌷,grass=🌿,hurricane=🌀,isle=🏝️,metal=🔩,moss=🟢,
mountain=⛰️,sand=⏳,seaweed=🌿🌊,sky=🌤️,storm=⛈️,swamp=🐸🌿,tobacco=🍂,tsunami=🌊⚠️,wall=🧱,wave=🌊,archipelago=🏝️🏝️,atomic bomb=☢️💣,
beach=🏖️,blade=🔪,boiler=🫕,bullet=🔫,cactus=🌵,clay=🏺,desert=🏜️,dew=💦,diamond=💎,dune=🏜️,electricity=🔌,fireworks=🎆,flower=🌸,
glass=🥃,grenade=💣,horizon=🌅,house=🏠,ivy=🍃,life=🧬,moon=🌙,mountain range=🏔️⛰️,pond=🪷💧,quicksand=🏜️🕳️,river=🏞️,rust=🟠🔩,
sandstone=🪨🏜️,sandstorm=🌪️🏜️,sound=🔊,steel=🔩✨,sun=☀️,aquarium=🐠🫙,bacteria=🦠,bird=🐦,blender=🥤🌀,bridge=🌉,dam=🧱🌊,day=🌞,
eclipse=🌑☀️,egg=🥚,glasses=👓,gold=🥇,golem=🗿,greenhouse=🏠🌱,gun=🔫,hay=🌾☀️,hourglass=⌛,human=🧍,lake=⛰️💧,light bulb=💡,mirror=🪞,
night=🌃,oasis=🌴💧,oxygen=🫁,perfume=🌸💨,plankton=🦐,pottery=🏺,pyramid=🔺🏜️,rainbow=🌈,ring=💍,robot=🤖,scissors=✂️,scythe=🌙🔪,
skyscraper=🏢,sunflower=🌻,sword=🗡️,telescope=🔭,tide=🌊🌙,time=🕰️,village=🏘️,water lily=🪷,waterfall=🏞️💦,windmill=🌬️🏠,window=🪟,
wire=➰,airplane=✈️,allergy=🤧,angel=😇,astronaut=🧑‍🚀,bank=🏦,barn=🛖,bayonet=🔫🔪,birdhouse=🐦🏠,blood=🩸,carbon dioxide=🏭💨,city=🏙️,
clock=🕒,cold=🥶,corpse=⚰️🧍,cyborg=🦾,double rainbow!=🌈🌈,duck=🦆,dynamite=🧨,eagle=🦅,electrician=🧑‍🔧⚡,excalibur=🗡️🪨,family=👪,
farmer=🧑‍🌾,fireman=🧑‍🚒,flamethrower=🔫🔥,gardener=🧑‍🌾🌷,grim reaper=💀🌙,hard roe=🐟🥚,hay bale=🌾🟨,hummingbird=🐦🌺,idea=💭💡,lamp=🛋️💡,
lawn mower=🌿⚙️,light=🔆,lightsaber=🗡️✨,lizard=🦎,love=❤️,microscope=🔬,music=🎵,needle=🪡,nerd=🤓,nest=🪹,oil=🛢️,omelette=🍳,
ostrich=🐦🦵,owl=🦉,ozone=🌐🛡️,paint=🎨,peacock=🦚,phoenix=🐦‍🔥,prism=🔺🌈,ruins=🏚️,safe=🔐,safety glasses=🥽,scarecrow=🧑‍🌾🌾,seagull=🐦🌊,
sickness=🤒,star=⭐,sunglasses=🕶️,surfer=🏄,swim goggles=🥽💧,taser=⚡🔫,the one ring=💍🔥,tool=🛠️,toucan=🐦🌈,tree=🌳,turtle=🐢,
twilight=🌆,unicorn=🦄,vase=🏺🌸,warrior=🧍🗡️,water gun=🔫💧,wind turbine=🌬️⚡,wizard=🧙,alarm clock=⏰,alligator=🐊,armor=🛡️,
black hole=🕳️🌌,bone=🦴,bonsai tree=🪴,caviar=🥄🐟,chameleon=🦎🌈,charcoal=🪵⚫,chicken=🐔,christmas tree=🎄,computer=🖥️,constellation=✨,
crow=🐦‍⬛,crystal ball=🔮,cuckoo=🐦🕒,dinosaur=🦕,dragon=🐉,drone=🛸📷,dry ice=🧊💨,duckling=🐥,egg timer=🥚⏲️,engineer=👷,family tree=👪🌳,
farm=🚜🏠,field=🌾🌾,fire extinguisher=🧯,fish=🐟,flashlight=🔦,forest=🌲🌳,frankenstein=🧟⚡,fridge=🧊🚪,fruit=🍎,galaxy=🌌,grave=🪦💐,
harp=🎶🪽,helicopter=🚁,herb=🌿🍵,hospital=🏥,ice=🧊,jedi=🧘🗡️,lava lamp=🌋💡,leaf=🍁,lighthouse=🗼💡,livestock=🐄🐖,mayonnaise=🥚🫙,
monarch=👑🧍,mummy=🧻🧟,narwhal=🐋🦄,oil lamp=🪔,optical fiber=🧵💡,palm=🌴,pegasus=🐴🪽,philosophy=🤔,pigeon=🕊️,pilot=🧑‍✈️,pitchfork=🔱,
rose=🌹,seaplane=✈️🌊,seasickness=🤢,sewing machine=🧵⚙️,shark=🦈,shuriken=✴️,skeleton=💀,smog=🏭🌫️,snow=🌨️,soap=🧼,soda=🥤,solar cell=🔋☀️,
space=🌠,spaceship=🚀🪐,starfish=⭐🌊,statue=🗽,steam engine=🚂⚙️,sundial=🕛☀️,super nova=💫💥,swimmer=🏊,thread=🧵,treehouse=🌳🏠,umbrella=☂️,
vampire=🧛,vulture=🦅💀,watch=⌚,wheat=🌾,wood=🪵,zombie=🧟,acid rain=🌧️☣️,alcohol=🍸,alien=👽,antarctica=🐧🧊,avalanche=🏔️💥,axe=🪓,
blizzard=🌨️🌬️,boat=🚣,broom=🧹,bulletproof vest=🦺,camel=🐫,campfire=🏕️🔥,chicken soup=🍲🐔,chicken wing=🍗,coconut=🥥,coffin=⚰️,cow=🐄,
crown=👑,darth vader=🖤🗡️,doctor=🧑‍⚕️,electric eel=🐍⚡,fabric=🧶,fence=🚧,fishing rod=🎣,flour=🌾🥣,flute=🪈,flying fish=🐟🪽,fossil=🦴🪨,
fountain=⛲,fruit tree=🌳🍎,glacier=🏔️🧊,gnome=🧙🌷,goat=🐐,godzilla=🦖🏙️,gravestone=🪦,graveyard=🪦🪦,hail=🌨️🧊,hammer=🔨,horse=🐎,
iceberg=🧊🌊,igloo=🧊🏠,internet=🌐💻,juice=🧃,knight=🏇🛡️,lemonade=🍋🥤,log cabin=🪵🏠,meat=🥩,mermaid=🧜‍♀️,meteoroid=🪨🌌,ninja=🥷,
paper=📄,parachute=🪂,pencil=✏️,penguin=🐧,pig=🐖,pinocchio=🤥,pipe=🚬,piranha=🐟🦷,planet=🪐,pterodactyl=🦖🪽,puddle=💧👢,rocket=🚀,
rope=🪢,santa=🎅,scalpel=🔪🏥,sheep=🐑,ski goggles=🥽⛷️,smoke=💨🔥,smoothie=🥤🍓,snow globe=🔮🌨️,snowball=⚪❄️,snowboard=🏂,snowman=⛄,
soap bubble=🫧,space station=🛰️,steamboat=🚢💨,sugar=🍚,sushi=🍣,swordfish=🐟🗡️,tardis=📦🌀,tea=🍵,train=🚆,tunnel=🚇,universe=🌌✨,
vegetable=🥦,wand=🪄,wheel=🛞,wild animal=🐾,woodpecker=🐦🪵,x-ray=🩻,yoda=👽🧘,alpaca=🦙,angler=🎣🧍,ant=🐜,armadillo=🐾🛡️,aurora=🌌🟩,
bacon=🥓,baker=🧑‍🍳,bandage=🩹,bbq=🍖🔥,beaver=🦫,bee=🐝,beer=🍺,bicycle=🚲,blueprint=📐,book=📖,butcher=🧍🥩,butterfly=🦋,candy cane=🍭🎄,
car=🚗,caramel=🍮,carrot=🥕,cart=🛒,castle=🏰,centaur=🐎🧍,chain=⛓️,chainsaw=🪚⛓️,chimney=🏠💨,cigarette=🚬,coconut milk=🥥🥛,confetti=🎊,
crayon=🖍️,dog=🐕,don quixote=🏇🌬️,dough=🥣,drunk=🥴,faun=🐐🧍,fireplace=🧱🔥,fox=🦊,french fries=🍟,frog=🐸,ghost=👻,gift=🎁,ham=🍖,
hedge=🌿🧱,hero=🦸,hippo=🦛,horseshoe=🐎🧲,iced tea=🍵🧊,jam=🍓🫙,jerky=🥩☀️,kite=🪁,lasso=🤠🪢,leather=👞,letter=✉️,lumberjack=🧔🪓,
manatee=🦭🐄,map=🗺️,mars=🔴🪐,marshmallows=🍡,meteor=☄️,milk=🥛,minotaur=🐂🧍,money=💵,monkey=🐒,mountain goat=🐐⛰️,newspaper=📰,
ninja turtle=🐢🥷,orchard=🍎🌳,origami=🦢📄,paper airplane=📄✈️,pasta=🍝,pencil sharpener=✏️🔪,petroleum=⛽,piggy bank=🐷💰,pillow=🛏️,
popsicle=🍧,printer=🖨️,pumpkin=🎃🌱,recipe=📜🍴,reindeer=🦌,roller coaster=🎢,ruler=📏,sailboat=⛵,sailor=🧑‍✈️⚓,sandpaper=📄🟫,saturn=🪐💍,
scorpion=🦂,seahorse=🐴🌊,sheet music=🎼,skateboard=🛹,sloth=🦥,smoke signal=🔥☁️,snake=🐍,solar system=☀️🪐,spider=🕷️,steak=🥩🔥,
stethoscope=🩺,story=📖💬,tent=⛺,the doctor=🧑‍⚕️🌀,titanic=🚢🧊,trojan horse=🐴🪵,tyrannosaurus rex=🦖,ufo=🛸,vacuum cleaner=🧹⚡,water pipe=🚰,
waterwheel=🛞💧,wild boar=🐗,wine=🍷,witch=🧙‍♀️,wolf=🐺,wool=🧶🐑,yak=🐂❄️,ambulance=🚑,bakery=🏠🥐,banana=🍌,batter=🥣🥚,beehive=🐝🏠,
bread=🍞,bus=🚌,butter=🧈,cannon=💣💨,cape=🦸🧣,cashmere=🧣🐐,cat=🐈,cauldron=🫕🧙,cereal=🥣🥛,cheese=🧀,christmas stocking=🧦🎄,
cookbook=📕🍴,cookie=🍪,cyclist=🚴,doge=🐕💬,doghouse=🐕🏠,donut=🍩,drum=🥁,electric car=🚗⚡,email=📧,fairy tale=🧚📖,firetruck=🚒,
fish and chips=🐟🍟,gingerbread house=🍪🏠,gingerbread man=🍪🧍,honey=🍯,husky=🐕❄️,ice cream=🍨,jack-o'-lantern=🎃,library=📚,mailman=🧍📬,
medusa=🐍👩,moth=🦋🌙,motorcycle=🏍️,nessie=🦕🌊,pie=🥧,pirate=🏴‍☠️,platypus=🦆🦫,rabbit=🐇,rat=🐀,roomba=🤖🧹,robot vacuum=🧹🤖,rv=🚐,
saddle=🐎💺,sand castle=🏰🏖️,seal=🦭,sledge=🛷,snowmobile=🛷⚙️,spaghetti=🍝🧵,sprinkles=🍬,steel wool=🔩🧶,sweater=🧥,tank=🛡️🚜,tractor=🚜,
vinegar=🍷🧂,wagon=🐎🛒,wallet=👛,web=🕸️,werewolf=🐺🌕,wrapping paper=🎁📄,yeti=🦍❄️,yogurt=🥛🦠,astronaut ice cream=🧑‍🚀🍨,banana bread=🍌🍞,
catnip=🐈🌿,fortune cookie=🥠,hamburger=🍔,ice cream truck=🚚🍦,keyboard cat=🐈🎹,lion=🦁,mac and cheese=🧀🍝,milk shake=🥤🍨,mold=🦠🍞,
mouse=🐁,mousetrap=🪤,parrot=🦜,pirate ship=⛵🏴‍☠️,pizza=🍕,sandwich=🥪,toast=🍞🔥,treasure map=🗺️❌,wax=🐝🕯️,bat=🦇,candle=🕯️,
cheeseburger=🍔🧀,computer mouse=🖱️,grilled cheese=🧀🔥,hamster=🐹,penicillin=💊,picnic=🧺,sphinx=🦁🧍,squirrel=🐿️,treasure=💰👑,batman=🦇🧍,
cake=🎂,flying squirrel=🐿️🪽,nut=🌰`;

const glyphs = new Map(LIST.replace(/\n/g, '').split(',').map((pair) => {
  const at = pair.lastIndexOf('=');
  return [pair.slice(0, at), pair.slice(at + 1)] as const;
}));

export const glyph = (id: string) => glyphs.get(id) ?? '❔';
export const hasGlyph = (id: string) => glyphs.has(id);
export const glyphIds = () => [...glyphs.keys()];
