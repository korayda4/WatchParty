import { Chat, GameController, Mic, PictureInPicture, Play, Popcorn, Question, Queue, ScreenShare, Settings, UserPlus } from "@/core/ui/icons";
import type { TourStep } from "@/core/ui/tour";
import type { RoomRole } from "./protocol";

const SEEN_KEY = "wf:tour";

/** The tour runs by itself once per browser; the help dialog can start it again. */
export const roomTour = {
  seen(): boolean {
    try {
      return localStorage.getItem(SEEN_KEY) === "1";
    } catch {
      return true;
    }
  },
  markSeen() {
    try {
      localStorage.setItem(SEEN_KEY, "1");
    } catch {
      /* private mode */
    }
  },
};

/** Room tour, in the order the eye meets the room. Targets are `data-tour` names in the room's markup. */
export function roomTourSteps(role: RoomRole): TourStep[] {
  const steps: (TourStep | false)[] = [
    {
      id: "welcome",
      icon: Popcorn,
      tint: ["#ff375f", "#ff9f0a"],
      targets: [],
      title: "Odaya hoş geldin",
      text: "Kısa bir turla videonun, yayının ve sohbetin nerede olduğunu gösterelim. Bir dakikadan kısa sürer, istediğin an geçebilirsin.",
    },
    {
      id: "link",
      icon: Play,
      tint: ["#ff3b30", "#ff9f0a"],
      targets: ["link", "stage"],
      title: "Video aç",
      text: "YouTube, .mp4 veya .m3u8 linkini yapıştırıp Aç'a bas. Oynatma, durdurma ve ileri sarma ikinizde aynı anda olur. Video oynarken kutu, imleç görüntünün üstündeyken belirir.",
    },
    {
      id: "games",
      icon: GameController,
      tint: ["#0a84ff", "#bf5af2"],
      targets: ["mode-switch"],
      title: "Birlikte oyun oyna",
      text: "İzle ile Oyunlar arasında tek tıkla geçebilirsin. 5 adet 1v1 ve 5 adet takımlı AI'ya karşı oyun ikinizde senkron açılır; videon kaldığı yerde bekler.",
    },
    {
      id: "screen",
      icon: ScreenShare,
      tint: ["#0a84ff", "#64d2ff"],
      targets: ["screen"],
      title: "Ekranını paylaş",
      text: "Netflix gibi gömülemeyen siteler için sekmeni yayınla. Sekmeyi seçerken “Sekme sesini de paylaş” kutusunu işaretle, yoksa arkadaşın sesi duymaz.",
    },
    {
      id: "media",
      icon: Mic,
      tint: ["#30d158", "#64d2ff"],
      targets: ["media"],
      title: "Mikrofon ve kamera",
      text: "Sesli sohbet odaya girince başlar. Mikrofonunu buradan kapatıp açabilir, istersen kameranı da açabilirsin.",
    },
    {
      id: "settings",
      icon: Settings,
      tint: ["#8e8e93", "#0a84ff"],
      targets: ["settings"],
      title: "Ayarlar",
      text: "Mikrofon, hoparlör ve kamera seçimi; yayın kalitesi, ses temizleme ve bağlantı sorun gidericisi burada.",
    },
    {
      id: "queue",
      icon: Queue,
      tint: ["#bf5af2", "#ff375f"],
      targets: ["queue"],
      title: "Sıra ve senkron",
      text: "Sıraya eklenen videolar, oynayan bitince kendiliğinden başlar. Bir video oynarken 3-2-1 ile ikinizde aynı anda başlatırsınız.",
    },
    {
      id: "chat",
      icon: Chat,
      tint: ["#5e5ce6", "#bf5af2"],
      targets: ["chat"],
      title: "Sohbet",
      text: "Yazışmak için. Sohbete atılan linklerin altında Aç ve Sıraya ekle çıkar; yeni mesajlar görüntünün köşesinde de belirir.",
    },
    {
      id: "pip",
      icon: PictureInPicture,
      tint: ["#64d2ff", "#30d158"],
      targets: ["pip"],
      title: "Başka sekmedeyken sohbet",
      text: "Mini pencere, sesli sohbeti ve mesajları her şeyin üstünde küçük bir pencerede tutar; başka sekmede ya da uygulamadayken de görürsün. Chrome'da mikrofonun açıkken sekme değiştirince kendiliğinden açılır.",
    },
    role === "host" && {
      id: "invite",
      icon: UserPlus,
      tint: ["#30d158", "#ffd60a"],
      targets: ["invite"],
      title: "Arkadaşını davet et",
      text: "Linki kopyalayıp arkadaşına gönder. Girdiğinde burada onay isteği çıkar, kabul edince odaya katılır. Bu sekmeyi açık tut.",
    },
    {
      id: "help",
      icon: Question,
      tint: ["#64d2ff", "#bf5af2"],
      targets: ["help"],
      title: "Yardım hep burada",
      text: "Kullanım rehberi ve bu tanıtım bu düğmede. Arkadaşın bağlıyken görüntü takılırsa sağ üstteki sinyal simgesine tıkla.",
    },
  ];
  return steps.filter((s): s is TourStep => !!s);
}
