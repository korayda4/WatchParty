import {
  Anchor,
  Bomb,
  Cards,
  Compass,
  Crosshair,
  Crown,
  Hockey,
  Planet,
  Shield,
  Target,
} from "@/core/ui/icons";
import type { GameDefinition, GameId } from "./contracts";
import { AirHockeyGame } from "./titles/air-hockey";
import { ArenaSoccerGame } from "./titles/arena-soccer";
import { BattleshipGame } from "./titles/battleship";
import { BomberArenaGame } from "./titles/bomber-arena";
import { ChessGame } from "./titles/chess";
import { CodenamesCoopGame } from "./titles/codenames-coop";
import { LastCardGame } from "./titles/last-card";
import { Pool8BallGame } from "./titles/pool-8ball";
import { TankArenaGame } from "./titles/tank-arena";
import { TowerDefenseGame } from "./titles/tower-defense";

/**
 * Open/Closed registry of 10 real, iconic WatchParty games:
 * 5 competitive 1v1 classics + 5 real 2vAI co-op games, each with bespoke cover art.
 */
export const GAMES: GameDefinition[] = [
  // ---- 5 × 1v1 Rekabetçi Klasikler ----
  {
    id: "chess",
    title: "Satranç",
    tagline: "Tam kurallı klasik strateji",
    description: "Rok, geçerken alma, terfi ve şah-mat kurallarıyla eksiksiz satranç. Arkadaşın yokken güçlü yapay zekaya karşı oyna.",
    category: "1v1",
    duration: "5-15 dk",
    supportsDifficulty: true,
    coverImage: "/games/chess.jpg",
    tint: ["#0a84ff", "#64d2ff"],
    icon: Crown,
    rules: [
      "Oda sahibi Beyaz, misafir Siyah taşlarla oynar; tahta her oyuncuya kendi açısından döner.",
      "Bir taşa tıklayınca geçerli tüm hamleler nokta ile gösterilir; rok ve piyon terfisi desteklenir.",
      "Rakip şahı mat eden oyunu kazanır.",
    ],
    Component: ChessGame,
  },
  {
    id: "pool-8ball",
    title: "8-Top Bilardo",
    tagline: "Gerçek fizik & ıstaka vuruşları",
    description: "Beyaz topu geriye çekip nişan al, düz veya çizgili grubunu temizle ve 8 numaralı siyah topu deliğe yolla.",
    category: "1v1",
    duration: "4-8 dk",
    isRealtime: true,
    supportsDifficulty: true,
    coverImage: "/games/pool-8ball.jpg",
    tint: ["#30d158", "#0a84ff"],
    icon: Target,
    rules: [
      "Sıran geldiğinde masa üstünde basılı tutup geriye doğru çek; nişan çizgisini ayarla ve bırak.",
      "İlk giren top oyuncuların grubunu (Düz 1-7 veya Çizgili 9-15) belirler. Kendi topunu soktukça sıran devam eder.",
      "Kendi grubunu bitirdikten sonra 8 numaralı siyah topu faul yapmadan sokan kazanır.",
    ],
    Component: Pool8BallGame,
  },
  {
    id: "last-card",
    title: "Son Kart",
    tagline: "UNO tarzı renk & aksiyon kartları",
    description: "+2, +4, Atla ve Renk Değiştir kartlarıyla rakibini zorla, elindeki tüm kartları ilk sen bitir.",
    category: "1v1",
    duration: "3-5 dk",
    supportsDifficulty: true,
    coverImage: "/games/last-card.svg",
    tint: ["#ff453a", "#ff9f0a"],
    icon: Cards,
    rules: [
      "Ortadaki kartla aynı renk veya aynı sayı/sembole sahip bir kart oyna ya da joker ile rengi değiştir.",
      "Atla (Ø) ve Yön (⇄) kartları 2 kişilik oyunda sana hemen bir tur daha kazandırır. +2 ve +4 kartları üst üste binebilir!",
      "Oynayacak kartın yoksa desteden kart çek. Elindeki son kartı atan kazanır.",
    ],
    Component: LastCardGame,
  },
  {
    id: "battleship",
    title: "Amiral Battı",
    tagline: "Klasik 10×10 gizli filo savaşı",
    description: "5 gemilik filonu gizlice yerleştir, radar atışlarıyla rakibinin tüm gemilerini batır.",
    category: "1v1",
    duration: "4-7 dk",
    supportsDifficulty: true,
    coverImage: "/games/battleship.jpg",
    tint: ["#0a84ff", "#30d158"],
    icon: Anchor,
    rules: [
      "Gemilerini tek tek yerleştir veya Rastgele ile anında diz, ardından Savaşa Hazırım'a bas.",
      "İsabetli her atış sana ekstra bir atış hakkı daha kazandırır.",
      "Gemilerin konumu şifreli tutulur; tüm düşman filosunu ilk batıran kazanır.",
    ],
    Component: BattleshipGame,
  },
  {
    id: "air-hockey",
    title: "Hava Hokeyi",
    tagline: "60fps hızlı masa hokeyi",
    description: "Fare veya parmakla tokmağını yönet, diske sert şutlar çek ve 7 gole ilk ulaşan ol.",
    category: "1v1",
    duration: "2-4 dk",
    isRealtime: true,
    supportsDifficulty: true,
    coverImage: "/games/air-hockey.jpg",
    tint: ["#64d2ff", "#ff375f"],
    icon: Hockey,
    rules: [
      "Oda sahibi sol (mavi), misafir sağ (kırmızı) tokmağı fare veya dokunmatikle kontrol eder.",
      "Tokmağı hızlı hareket ettirerek daha sert şutlar çıkarabilirsin.",
      "İlk 7 gole ulaşan maçı kazanır.",
    ],
    Component: AirHockeyGame,
  },

  // ---- 5 × Takımlı AI'ya Karşı (2vAI Gerçek Oyunlar) ----
  {
    id: "arena-soccer",
    title: "Saha Futbolu 2v2",
    tagline: "HaxBall tarzı 2v2 AI maçı",
    description: "Arkadaşınla paslaş, boş alanlara koş ve 2 kişilik AI takımına (Forvet + Kaleci) karşı golleri sırala!",
    category: "coop-ai",
    duration: "2-3 dk",
    isRealtime: true,
    supportsDifficulty: true,
    coverImage: "/games/arena-soccer.jpg",
    tint: ["#30d158", "#0a84ff"],
    icon: Planet,
    rules: [
      "WASD veya ok tuşlarıyla sahada koş (dokunmatikte/farede basılı tutarak yönlendir).",
      "Topun yanındayken Boşluk tuşu veya tık ile sert pas ya da şut çek.",
      "2 dakika sonunda önde olan ya da 5 gole ilk ulaşan kazanır (beraberlikte Altın Gol).",
    ],
    Component: ArenaSoccerGame,
  },
  {
    id: "tank-arena",
    title: "Tank Savaşı",
    tagline: "Seken mermili 2vAI tank arenası",
    description: "Duvarlardan seken toplar ve yıkılabilir siperlerle 5 bölüm boyunca AI tank filosuna karşı omuz omuza savaşın.",
    category: "coop-ai",
    duration: "4-6 dk",
    isRealtime: true,
    supportsDifficulty: true,
    coverImage: "/games/tank-arena.jpg",
    tint: ["#0a84ff", "#ff9f0a"],
    icon: Crosshair,
    rules: [
      "WASD veya ok tuşlarıyla rastgele oluşan labirentte sür, fare ile nişan al, tıkla ateş et (5 mermi şarjör).",
      "Mermiler duvarlardan 2 kez seker — dikkat et, seken kendi mermilerin seni de vurabilir!",
      "Yerde çıkan 7 süreli özel gücü topla ve 5 labirent bölümünü temizle.",
    ],
    Component: TankArenaGame,
  },
  {
    id: "tower-defense",
    title: "Kale Savunması",
    tagline: "Ortak ekonomili kule savunması (2vAI)",
    description: "4 farklı kuleyi (Lazer, Topçu, Buz, Nişancı) ortak altın havuzuyla kurup yükseltin, 10 dalgalık AI ordusunu durdurun.",
    category: "coop-ai",
    duration: "5-8 dk",
    isRealtime: true,
    supportsDifficulty: true,
    coverImage: "/games/tower-defense.jpg",
    tint: ["#bf5af2", "#0a84ff"],
    icon: Shield,
    rules: [
      "Haritadaki + noktalarına tıklayıp ortak altınla kule kurun; kurulu kuleleri 3. seviyeye kadar yükseltebilirsiniz.",
      "Buz kulesi düşmanları yavaşlatır, Topçu alan hasarı verir, Nişancı uzun menzilden ağır vurur.",
      "Kale canı sıfırlanmadan 10 dalgayı (5. ve 10. dalga Boss dahil) temizleyin!",
    ],
    Component: TowerDefenseGame,
  },
  {
    id: "bomber-arena",
    title: "Bombacı Arena",
    tagline: "Klasik labirent bombacı (2vAI)",
    description: "Sandıkları patlatıp +Bomba, +Alev ve +Hız güçlendirmelerini toplayın, AI botlarını köşeye sıkıştırıp 3 arenayı geçin.",
    category: "coop-ai",
    duration: "3-5 dk",
    isRealtime: true,
    supportsDifficulty: true,
    coverImage: "/games/bomber-arena.jpg",
    tint: ["#ff9f0a", "#ff453a"],
    icon: Bomb,
    rules: [
      "WASD veya ok tuşlarıyla labirentte dolaş, Boşluk tuşuyla bomba bırak ve alev hattından kaç!",
      "Patlayan sandıklardan çıkan +B (ek bomba), +A (geniş alev) ve +H (hız) güçlendirmelerini topla.",
      "3 arenadaki tüm AI botlarını imha ederek kazanın.",
    ],
    Component: BomberArenaGame,
  },
  {
    id: "codenames-coop",
    title: "Gizli Kelime",
    tagline: "5 Deneme Kelime & 5'li Kelime Zinciri",
    description: "İki mod bir arada: 5 denemede gizli kelimeyi bul (Yeşil/Sarı/Kırmızı) veya 5 baş harften bağlantılı kelime zincirini çöz!",
    category: "coop-ai",
    duration: "3-5 dk",
    supportsDifficulty: false,
    coverImage: "/games/codenames-coop.svg",
    tint: ["#30d158", "#0a84ff"],
    icon: Compass,
    rules: [
      "5 Deneme Modu: Gizli kelimeyi 5 hakta bul! Doğru yerdeki harf Yeşil, yanlış yerdeki Sarı, kelimede olmayan Kırmızı olur.",
      "Zincir 5 Modu: İlk kelimeden yola çıkıp 5 baş harfe göre bağlantılı kelimeleri sırayla bul (örn. UÇAK → PİLOT → KASK → CAM → KIRIK).",
      "Zincir 5'te bilemeyen sırayı diğer oyuncuya devreder; istersen kendi 5'li zincirini yazıp arkadaşına sorabilirsin!",
    ],
    Component: CodenamesCoopGame,
  },
];

const BY_ID = new Map<GameId, GameDefinition>(GAMES.map((g) => [g.id, g]));

export function getGameById(id: GameId): GameDefinition | undefined {
  return BY_ID.get(id);
}
