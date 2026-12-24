# Seminer Asistanı (masaüstü sürümü)

Haftalık seminer konularını (dönem takvimi PDF’inden) yapay zekâ ile hikâye gibi anlatan, uygun videoyu bulup izleten, bilgi soruları soran ve gençlerin sorularına önceden onaylanmış cevaplarla karşılık veren Windows / macOS uygulaması.
Uygulama kendi yapay zekâ katmanını taşır; Claude hesabına ya da başka bir ürüne bağlı değildir. Her kurum kendi OpenAI ya da Google Gemini API anahtarını girer; kullanım ücreti doğrudan sağlayıcıya ödenir.

## Kullanıcı için kurulum

1. **Windows:** `Seminer-Asistani-<sürüm>-win-x64.exe` dosyasını çalıştırın. Program imzasızsa Windows “bilgisayarınızı korudu” uyarısı verir: *Ek bilgi → Yine de çalıştır*.
   **macOS:** `.dmg` dosyasını açıp uygulamayı Uygulamalar klasörüne sürükleyin. İmzasız ya da noter onaysızsa ilk açılışta uygulamaya sağ tıklayıp *Aç* deyin; olmazsa Terminal’de `xattr -dr com.apple.quarantine "/Applications/Seminer Asistanı.app"` çalıştırın.
2. İlk açılışta **Ayarlar** penceresi kendiliğinden açılır. Sağlayıcıyı seçin (OpenAI ya da Google Gemini), API anahtarını yapıştırıp *Kaydet*’e basın, ardından *Bağlantıyı dene*’ye basın.
3. Ana ekranda dönemi ve haftayı seçin. Her haftanın iki konusundan biri “Önerilen” olarak işaretlidir; konuyu açıp paketi (anlatım, sorular, video) PDF metniyle karşılaştırarak onaylayın, sonra seminere başlayın.
4. Yeni dönem PDF’i geldiğinde ana ekrandaki dönem ekleme sihirbazından yükleyin. Yeni dönem sıfırdan başlar; önceki dönemler silinmez.

**Model adları:** Bunlarla uğraşmanız gerekmez. Yazılı model anahtarınızda kapalıysa, günlük hakkı dolduysa ya da yanıt vermiyorsa program sıradaki uygun modeli kendisi dener, çalışanı hatırlar ve sonraki isteklerde onu kullanır (`core/ai/models.js`; metin, ses tanıma ve seslendirme için). Tanımadığı yeni modelleri anahtarın kendi listesinden seçer, bu yüzden bir model ileride kaldırılsa da çalışmayı sürdürür. O anda seçilen model *Ayarlar → Gelişmiş: model adları* bölümünde yazar. Sağlayıcı, anahtar ya da model ayarı değişince bu hafıza sıfırlanır.

**Menü:** Üst şeritte *Takvim*, *Kayıtlar ve raporlar*, *Dönemler* ve *Ayarlar* bulunur (seminer sürerken yalnızca Ayarlar kalır). Ayarlar sekiz bölümlü tek penceredir: Yapay zekâ, Ses, Video, Salon modu, Renkler ve logo, Sistem kontrolü, Yedekleme, Gizlilik ve sürüm. Program açılırken amblemli kısa bir geçiş oynar; tıklayınca geçer, *Renkler ve logo* bölümünden kapatılır. (`renderer/host-menu.js`)

**Yedekleme:** *Ayarlar → Yedekleme → Yedek al* seminer kayıtlarını, faaliyet raporlarını, fotoğrafları, onayları, konu paketlerini, dönemleri ve ayarları tek .zip dosyasına yazar ve yazdığını baştan okuyup doğrular. API anahtarları ve hazırlanan sesler yedeğe girmez; yeni bilgisayarda anahtar bir kez girilir, sesler yeniden hazırlanır. Yedek şifresizdir. *Yedek dosyası seç…* dosyayı önce tümüyle denetler, içinde ne olduğunu gösterip sorar; şimdiki kayıtlar `onceki-kayitlar` klasörüne alınır ve *Son yüklemeyi geri al* ile dönülür. Yükleme yarıda kesilirse program açılışta eski kayıtlara döner. Son yedeğin üzerinden 30 gün geçince takvimde kısa bir hatırlatma çıkar. (`core/yedek.js`)

**Dönemler:** Biten dönem *Dönemi kapat* ile takvimden kalkar; o dönemin seminer kayıtları ve raporları da listeden çıkar. Kapatmak hiçbir şeyi silmez, *Geri aç* ile döner. *Kalıcı olarak sil* yalnızca kapalı dönemde çalışır: dönemin metinleri, paketleri, onayları, kayıtları ve fotoğrafları silinir (programla gelen dönemde yalnızca kayıtlar silinir). Yeni dönem PDF’i kaydedilince önceki dönemi kapatma önerilir. (`core/donem.js`)

**Toplu rapor:** *Kayıtlar ve raporlar* listesi dönem ve aya göre süzülür; listedeki seminerlerin raporları tek PDF yapılır (her rapor bir sayfa). Fotoğrafı, ili ya da katılımcı sayısı eksik raporlar adıyla yazılır.

**Onay ekranındaki yardımcılar:** *Seminere hazır mı?* sesleri, interneti, videoyu, hazır soruları ve onayı denetler. *Duyuru afişi* konu, tarih, saat ve yerle A4 afiş yapar; resim olarak kaydedilir ya da yazdırılır. Son 45 günde yapılan başka bir seminer varsa seminer onun üç maddelik hatırlatmasıyla başlar (istenirse kapatılır). Video bitince seminer beş saniye sonra kendisi devam eder; video oynatılamazsa ya da internet yoksa kısa bir geri sayımdan sonra atlanır. YouTube bildirim göndermezse ya da video erken bitirilmek istenirse *Videoyu bitir, devam et* düğmesi çalışır.

**Ses kalitesi:** Bilgisayarda çalışan seste metin okunmadan önce okunduğu gibi yazılır (sayılar, tarihler, Romen rakamları, kısaltmalar, kesme ve düzeltme işaretleri; `okunus`, `core/local-tts/engine.js`), kısa parçalara bölünür ve 12 adımda üretilir. Hız, kayıt esnetilerek değil üretirken uygulanır; her hız ayrı kaydedilir. Bulut sesinde hız çalarken ayarlanır, bu yüzden 1 dışındaki hız sesi pürüzlendirebilir. Bulut sesi seminer sırasında alınamazsa ve bilgisayardaki ses indirilmişse o kullanılır; cihaz sesine en son düşülür. Onay ekranındaki *Slaytların sesini dinle* listesinde beğenilmeyen slaytın sesi yeniden üretilir.

**Faaliyet raporu:** Kapanış ekranındaki *Faaliyet raporu* düğmesi ve *Seminer kayıtları* listesindeki *Önizleme*, kurumun tek sayfalık rapor formatını (ölçüler ve başlık kurumun kendi formundan) doldurulmuş olarak açar. Faaliyet adı, katılımcı sayısı ve tarih kayıttan gelir. Açıklama hazır konularda yazılıdır, yeni PDF’lerde paketle birlikte yapay zekâ yazar; video, tartışma ve sorular yalnızca gerçekten yapıldıysa eklenir. İl ve ilçe listeden seçilir (81 il, 973 ilçe), son seçim hatırlanır. Dört fotoğrafı kullanıcı koyar. Bütün yazılar kâğıdın üstünde düzeltilebilir. Kâğıt PDF olarak kaydedilir ya da yazdırılır. Fotoğraflar `rapor` klasöründe, yalnızca bu bilgisayarda durur, hiçbir yere gönderilmez; kayıt silinince onlar da silinir. (`renderer/host-rapor.js`)

**Kurallar yeni PDF’lerde de aynıdır:** Hazır konulardaki bütün kurallar (kaynağın sesi, kaynak anmama, “quiz” yerine “soru”, dinleyiciyi hocaya yönlendirmeme, dışarıda bırakılanlar, soru sayısı ve biçimi, eşitlik bozma cümleleri) yeni PDF’ten hazırlanan paketlere de uygulanır: istemde yazar, paket kaydedilmeden otomatik denetlenir, uymayan yer yeniden yazdırılır. Görseller, takım yarışması, salon modu, özet, kayıt ve soru kapısı her dönemde aynı çalışır.

**Yeni PDF ve ücretsiz anahtar:** Birden çok konu arka arkaya hazırlanırken Google yoğunsa ya da dakikalık sınır dolarsa program bekleyip kendiliğinden yeniden dener. Günlük hak dolarsa durur, hakkın ne zaman yenileneceğini söyler ve *Kalan N konuyu sürdür* düğmesini gösterir. Biten paketler kayıtlıdır; program açık kaldıkça yarım kalan konunun tamamlanmış adımları da yeniden istenmez. Hazırlık sürerken bilgisayar uykuya geçmez.

**Renkler ve logo:** *Ayarlar → Renkler ve logo* düğmesi sekiz hazır renk düzeni (Ülkü Ocakları, Al Bayrak, Kızılelma, Ötüken, Köz, Turkuaz, Bozkır, Lacivert), iki renkle kendi düzeninizi kurma, açık/koyu görünüm, kurum adı ve kurum logosu seçeneklerini sunar. Seçim hemen uygulanır ve bu bilgisayarda saklanır. Yazıların okunaklı kalması için çok açık ya da çok koyu renklerin tonu kendiliğinden ayarlanır. Program Ülkü Ocakları amblemiyle gelir; başka bir logo seçilirse üst şeritte ve (Windows’ta, işaretliyse) masaüstü, Başlat menüsü ve pencere simgesinde o kullanılır.

**Sayfalar kendiliğinden ilerler:** Seminerde “Atla” düğmesi yoktur. Bir sayfanın anlatımı bitince sıradaki açılır; tartışma 2 dakika, bilgi soruları 20 saniye sürer, sonra kapanış ekranı gelir. Kapanış konuşması bitince soru ekranı kendiliğinden açılır. Gerekirse sunum kumandasının ileri tuşu ya da sağ ok sıradaki sayfaya geçer.

**Hazır sorular ve cevaplar (yedek düzen):** *Ayarlar → Gizlilik ve sürüm* bölümünde “Soruları yapay zekâ cevaplasın” kapatılırsa kullanılır. Gençlerin soruları, önceden yazılıp onaylanmış listeden cevaplanır; internet gerekmez, hiçbir şey dışarı gitmez. Görevli sorudan bir iki kelime yazar (Türkçe harfsiz yazım, ek farkı ve küçük yazım yanlışı sorun olmaz), soruyu seçer; cevap ekranda görünür ve okunur. 31 konunun her birinde 12 soru vardır (`seed/packages/*.json` içinde `sc`, yerleşik iki konuda `index.html` içindeki `scb`). Onay ekranındaki *Hazır sorular ve cevaplar* bölümünde okunur, istenmeyen çıkarılır, kendi sorunuz eklenir ve “okudum” işaretlenir; işaretlenmeden seminerde çıkmaz. Listede olmayan soru *Soruyu not al* ile saklanır, cevabı sonra onay ekranından yazılır. Cevapların sesi *Sesleri önceden hazırla* kapsamındadır. Yeni PDF’lerde sorular paketle birlikte hazırlanır ve aynı kurallarla denetlenir: kaynağı anan, kaynakta olmayan sayı içeren ya da bilgi sorusunu yineleyen soru alınmaz. Kayıt: `sorular/<konu>`. (`renderer/host-soru.js`)

**Başkan özeti:** *Kayıtlar ve raporlar → Başkan özeti* seçilen ayın ya da dönemin tek sayfalık özetini açar: yapılan seminer ve takvimdeki hafta sayısı, toplam katılım, ortalama ve önceki ayla farkı, en kalabalık seminer, katılım çubukları, eksik raporlar ve gelecek ayın konuları. Yalnızca bu bilgisayardaki kayıtlardan hesaplanır; yapay zekâ kullanılmaz, kişi adı yer almaz. Yazdırılır ya da PDF olarak kaydedilir. (`renderer/host-rapor.js`)

**Listede olmayan soruyu yapay zekâya sorma (varsayılan kapalı):** *Ayarlar → Gizlilik ve sürüm* bölümünden açılırsa soru ekranında *Bu soruyu yazarak sor* düğmesi çıkar. Kapalıyken çekirdek soruyu hiçbir yere göndermez (`core/index.js`, `qaAsk`). Açıkken cevap; seminer metni, Türkçe Vikipedi’den o anda çekilen bilgi (ücretsiz; yalnızca sorunun anahtar sözcükleri gönderilir) ve yapay zekânın genel bilgisi harmanlanarak verilir. API anahtarı izin veriyorsa sağlayıcının web araması da kullanılır. Seminerin konusuyla ilgisi olmayan sorular cevaplanmaz: “Nasılsın?” gibi sözleri program kendisi tanır, geri kalanı cevaptan önce kısa bir istekle ayrılır (`core/web-facts.js`). Google’ın şartları, Gemini’nin 18 yaşından küçüklere yönelik uygulamalarda kullanılmasına izin vermez.

**Üslup:** Seminerler PDF’in kendi diliyle, tarafsızlaştırılmadan anlatılır. Yeni bir PDF tanıtıldığında önce o PDF’in dili incelenir (dönem kurulumunda “PDF’in üslubu” başlığında görünür), sonra her konunun paketi hazırlanırken o konunun kendi metninin üslubu ayrıca çıkarılır ve bütün metinler bu sesle yazılır. Hakaret, bir topluluğu aşağılayan ya da şiddete çağıran cümleler alınmaz; onay ekranındaki “Pakete alınmayanlar” listesinde görünür.

**Salon modu:** *Ayarlar → Salon modu* içinde “Seminerler kendiliğinden salon modunda başlasın” işaretlenir ya da seminer sırasında *Salon modu* düğmesine (Windows’ta F11) basılır: tam ekran, perdeden okunacak büyük yazı, Ayarlar düğmesi gizli. Yazı her slaytta ekrana sığacak en büyük boya kendiliğinden ayarlanır. Sunum kumandası (PageDown/PageUp) ve ok tuşları slaytı ilerletir ya da geri alır, boşluk tuşu duraklatır, Esc salon modundan çıkar. Soruda süre işlerken “ileri” önce cevabı açar, ikinci basış sonraki slayta geçer. Alttaki düğmeler fare oynayınca görünür. Seminer sürerken ekranın kararması engellenir.

**Salon sesi:** Salon modundayken doğal ses (bulut ya da bilgisayardaki) işlenerek çalar: uğultu süzülür, gövde ve anlaşılırlık artar, kısık heceler öne çıkar, düzey yükselir (deneme sesinde “Güçlü” ortalama 6 dB, “Çok güçlü” 8 dB; kısık bölümler 10-12 dB), sondaki sınırlayıcı çatlamayı önler. Düzey *Ayarlar → Salon modu*’ndan seçilir ve oradan dinlenir. Cihaz sesi ve YouTube videosu işlenemez; bunlar bilgisayarın ses düzeyiyle açılır.

**Slayt görselleri:** Onay ekranındaki *Uygun görselleri uygulama bulsun* düğmesi, her slayt için Türkçe Vikipedi ve Wikimedia Commons’ın serbest arşivinden (ücretsiz, anahtar gerekmez) gerçek fotoğraf, harita ve belge arar; yapay zekâ yalnızca neyin aranacağını ve hangi adayın uyduğunu söyler (seminer başına iki küçük istek), resim çizilmez. Yalnızca kamu malı, CC0, CC BY ve CC BY-SA lisanslı görseller alınır; lisans gerektiriyorsa görselin altında sahibi ve lisansı küçük yazıyla görünür. Peygamber ve kutsal kişi tasvirleri, şiddet ve çıplaklık içerenler elenir. Uygun aday yoksa slayt görselsiz kalır. *Başka bul*, *Kaldır* ve *Kendi görselim* ile her slayt ayrı düzenlenir. Seçim açıklamalara göre yapıldığı için görselleri başlatmadan önce gözden geçirin.

**Takım yarışması:** Onay ekranında 2, 3 ya da 4 takım seçilir, adları yazılır; *Takım kartlarını yazdır* her takıma bir A4 sayfada A, B, C, D kartı basar (az boya seçeneği vardır). Sayfalar kendiliğinden ilerler; bilgisayar başındaki görevli yalnızca kartları işaretler. *Bekle* düğmesi geri sayımı durdurur:
1. *Kurallar:* sorulardan önce takımlar tanıtılır, kurallar okunur; 15 saniye sonra ya da “Hazırız, başlayalım” ile ilk soruya geçilir.
2. *Sorular:* 30 saniye konuşulur; “Kartları kaldırın!” denince sözcüler kartını kaldırır, görevli harfleri işaretler (perdede yalnızca “cevap alındı” yazar). Bütün takımlar işaretlenince cevap 5 saniye sonra açılır; eksik takım varsa *Cevabı aç*’a basılır. Açıklama bitince sıradaki soru gelir. Doğru cevap 10 puandır, yanlışın cezası yoktur; işaret cevap açıldıktan sonra da düzeltilebilir.
3. *Eşitlik:* birincilik eşitse eşit takımlara doğru/yanlış ek soru sorulur (A doğru, B yanlış; 5 puan, en çok iki kez). Ek sorular onay ekranında görünür. Pakette ek soru yoksa birincilik paylaşılır.
4. *Sonuç:* kazanan ekranı, ardından kapanış. Puanlar kaydedilmez.

Puan yalnızca doğru cevabı belli olan sorulardan gelir; tartışma puansızdır ve görevlinin konuyu bilmesi gerekmez. Okunan bütün yarışma cümleleri *Sesleri önceden hazırla* kapsamındadır.

**Özet ve kayıt:** *Özeti yazdır* slaytların maddelerini, soruları ve cevaplarını tek A4 sayfaya sığdırır; yazdırılır ya da PDF olarak kaydedilir. *Yazdır*, kâğıdı bilgisayarın PDF görüntüleyicisinde (Windows’ta genellikle Edge) açar; önizleme ve yazıcı seçimi oradadır. Kapanış ekranında katılan kişi sayısı yazılıp *Seminer kaydına ekle*’ye basılırsa tarih, konu, sayı ve süre kaydedilir (kişi adı tutulmaz). Liste ana ekrandaki *Seminer kayıtları* düğmesindedir; yapılan konular takvimde “Yapıldı” rozetiyle görünür.

**Seminer sonundaki sorular:** Kapanış konuşması bitince “Soru sor” ekranı açılır. Soru *Mikrofon* düğmesiyle sesle ya da yazarak sorulur, seçili yapay zekâ sağlayıcısı cevaplar, cevap ekranda görünür ve okunur. Yalnızca o seminerin konusuna cevap verilir: önce kısa bir ayırma isteği sorunun konuyla ilgisine bakar, ilgisizse cevap hiç istenmez (`core/web-facts.js`). Ses yalnızca düğmeye basılınca kaydedilir, diske yazılmaz; yazıya çevrilmek üzere sağlayıcıya gider, orada bir süre saklanır ve geri alınamaz. *Ayarlar → Gizlilik ve sürüm* bölümünden mikrofon ya da yapay zekâya sorma kapatılabilir; kapalıyken çekirdek ne sesi ne soruyu gönderir (`core/index.js`: `sttTranscribe`, `qaAsk`). 0.8.1 ve 0.9.0’dan gelen kurulumlarda iki seçenek bir kez açılır, sonra kullanıcının seçimi korunur (`soruSur`).

**Ses:** Varsayılan ses cihazın kendi sesidir (ücretsiz, çevrimdışı çalışır, robotik duyulabilir). Daha doğal bir ses için *Ayarlar → Bulut sesi*’nde Google (Gemini) anahtarı girin, bir ses seçin ve *Sesi dene* ile dinleyin; sonra seminer onay ekranındaki *Ses* listesinden “Bulut sesi”ni seçin. Bulut sesi için anlatım metni Google’a gönderilir ve kullanım ücretlendirilebilir. Metin yapay zekâsı olarak OpenAI seçiliyse bile ses için ayrı bir Google anahtarı kullanılabilir. OpenAI’ın eski konuşma uç noktaları 6 Ocak 2027’de kapanacağı için bulut sesi yalnızca Gemini ile sunulur.

**Seminere hazırla:** Bulut sesi kullanıyorsanız seminerin onay ekranındaki *Sesleri önceden hazırla* bölümü, o seminerin tüm anlatım, bilgi sorusu ve açıklama seslerini baştan üretip bu bilgisayara kaydeder (seminer başına yaklaşık 30 MB; ilk üretim birkaç dakika sürer ve Google kullanım ücreti doğurur). Hazırlanan seminer sırasında ses beklenmez, internet kopsa ya da anahtar silinse de aynı sesle çalar ve aynı ses için ikinci kez ücret çıkmaz. Hazırlık durdurulup sürdürülebilir; sağlayıcının istek sınırına takılırsa kendiliğinden bekleyip devam eder, başka bir hatada nedenini ve ne yapılacağını yazarak durur. Ayarlardaki ses ya da konuşma modeli değişirse hazır sesler o ayara ait olmadığı için seminer yeniden “hazır değil” görünür (eski dosyalar silinmez). Yer açmak için seminerin kendi ekranındaki *Bu seminerin seslerini sil* ya da *Ayarlar → Hazırlanan sesler* kullanılır; önbellek en çok 3 GB tutar, dolunca en eski dosyalar silinir.

**Bilgisayarda çalışan ücretsiz ses:** Ayarlar → Doğal ses → “Bu bilgisayarda çalışan ses” → indir (Supertonic 3, yaklaşık 400 MB, bir kez). Anahtar, internet ve günlük sınır gerekmez. Kod MIT, model OpenRAIL-M lisanslıdır; model uygulamayla dağıtılmaz, kullanıcı kendi bilgisayarına indirir. Modelin geliştiricisi projeyi Eylül 2026’da arşivledi. GitHub Actions gerçek modeli indirip Türkçe cümle üreterek dener (`GERCEK SES` satırları).

**Ücretsiz video araması:** Ücretsiz Gemini anahtarında web araması kapalıdır. Ayarlar’a ücretsiz bir YouTube Data API v3 anahtarı girilirse videolar doğrudan YouTube’da aranır (günde 100 arama).

**Yavaş bağlantı (telefon interneti):** Bütün internet istekleri iki yoldan denenir. İlk yol (Node) bağlantıyı kuramazsa aynı istek tarayıcının ağ katmanından gönderilir; çalışan yol hatırlanır. Sunucuya ulaşmış bir istek ikinci kez gönderilmez. Görsel ve video aramasında kopan istek bir kez yinelenir. İletiler gerçek nedeni ve kısa hata kodunu yazar (iki yol da denendiyse ikisinin kodunu); ayrıntı `gunluk.txt` dosyasındadır (yalnızca sunucu adı ve kod). Sistem kontrolünün internet satırı her adresi ayrı ayrı yazar.

**Sistem kontrolü:** *Ayarlar → Sistem kontrolü* uygulamanın çalışması için gereken her şeyi tek tek dener: anahtarlar, internet, metin ve ses tanıma modelleri, web araması, bulut sesi, YouTube, kayıt klasörü ve boş alan, cihazdaki Türkçe ses, mikrofon ve hoparlör. Sonuç sade Türkçe ile listelenir; bir sorun varsa yanında ne yapılacağı yazar. *Mikrofonu dene* ve *Hoparlörü dene* düğmeleri aygıtları sınar. *Raporu kopyala* anahtar içermeyen bir metin verir (destek istemek için paylaşılabilir). Kontrol sağlayıcıya birkaç küçük istek gönderir (toplam birkaç kuruş); anahtar yoksa hiçbir istek göndermez.

**YouTube hatası 153:** Video “Hata 153” ya da “oynatılamıyor” derse *Ayarlar → Gelişmiş: YouTube videosu açılmıyorsa* bölümüne kurumunuzun `https://` ile başlayan bir adresini yazın (Referer). Bu ayar bu sürümde gerçek YouTube’a karşı denenmemiştir.

## Veri ve gizlilik

- Kayıtlar yalnızca bu bilgisayarda tutulur: Windows’ta `%APPDATA%\SeminerAsistani`, macOS’ta `~/Library/Application Support/SeminerAsistani`. İçinde `kayit/` (paketler, onaylar, dönemler), `ses/` (önceden hazırlanan ve çalınan bulut sesi dosyaları), `gorsel/` (slaytlara konan görseller), `ayarlar.json`, `anahtarlar.json`, varsa `kurum-logo.png` ile `kurum-simge-….ico` ve `gunluk.txt` bulunur. Kayıt klasörünü başka yere almak için `SEMINER_DATA_DIR` ortam değişkeni kullanılır.
- API anahtarı işletim sisteminin şifreleme hizmetiyle (Windows DPAPI, macOS Anahtarlık; Electron `safeStorage`) şifreli saklanır, sayfaya hiç gelmez, ekrana geri yazılmaz ve günlüğe girmez. Şifreleme kullanılamıyorsa Ayarlar bunu uyarı olarak gösterir.
- Sağlayıcıya giden veriler: konu metinleri ve PDF’ten alınan ilgili bölümler, bilgi soruları, seminer sonunda sorulan sorular ve (Mikrofon’a basılınca) sorunun ses kaydı, bulut sesi seçiliyse anlatım metni. Gemini şartları hizmetin 18 yaşından küçüklere yönelik uygulamalarda kullanılmasına izin vermez ve ücretsiz kullanımda gönderilenlerin ürün geliştirmede kullanılabileceğini söyler (https://ai.google.dev/gemini-api/terms); salonda 18 yaşından küçükler varsa yapay zekâya soru kapatılmalıdır. OpenAI isteklerinde `store:false` gönderilir. “Soru sor”da sorunun anahtar sözcükleri Türkçe Vikipedi’ye gönderilir. Görsel ararken slayt başlıkları ve maddeleri yapay zekâ sağlayıcısına, arama sözcükleri Vikipedi ve Wikimedia Commons’a gider. Seçilen PDF’in kendisi diske yazılmaz; yalnızca okunan metin parçaları saklanır.
- Videolar YouTube’un gömülü oynatıcısıyla (`youtube-nocookie.com`) izlenir; bu sırada YouTube ile bağlantı kurulur.

## Geliştirici için

Gereksinim: Node.js 22.12 ya da üstü. Python 3 yalnızca `npm run renderer` için gerekir.

```
npm install          # electron ve electron-builder’ı kurar (bu sürümde package-lock.json yoktur; ilk kurulumdan sonra üretileni ekleyin)
npm start            # uygulamayı geliştirme kipinde açar
npm test             # birim testleri: yapay zekâ bağdaştırıcıları, çekirdek, Electron kabuğu (sahte Electron ile), ses önbelleği ve sistem kontrolü
npm run dist:win     # Windows kurulum programı (Windows’ta çalıştırın)
npm run dist:mac     # macOS disk görüntüsü (macOS’ta çalıştırın; Intel + Apple Silicon)
```

Kurulum programlarını kendi bilgisayarınızda üretmek zorunda değilsiniz: `.github/workflows/build.yml` GitHub Actions’ta önce birim testlerini Linux’ta çalıştırır, geçerse hem Windows hem macOS için kurulum programını üretir (Actions → *Run workflow* ya da `v0.1.0` gibi bir etiket). Birim testleri Windows ve macOS’ta henüz denenmedi; orada başarısız olurlarsa üretim yine de sürer. Çıktılar iş akışının “Artifacts” bölümünde görünür. Kilit dosyasını eklediyseniz iş akışındaki `npm install` satırını `npm ci` yapın.

GitHub’a tarayıcıdan yüklerken dikkat: depo **Özel (Private)** olmalı (içinde dönem PDF’inden üretilmiş içerik var). Tarayıcıdan tek seferde en çok 100 dosya (her biri en çok 25 MiB) yüklenir; bu klasörde 99 dosya var. `.github` klasörü gizlidir (macOS Finder’da Cmd+Shift+. ile görünür) ve sürükle-bırakta atlanabilir. Yükledikten sonra depoda `.github/workflows/build.yml` dosyasının olduğunu kontrol edin; yoksa *Add file → Create new file* ile dosya adına `.github/workflows/build.yml` yazıp içeriği yapıştırın.

**Uçtan uca testler** (gerçek Chromium + gerçek çekirdek + sahte sağlayıcı sunucusu; gerçek API çağrısı yapmaz):

```
npm install --no-save playwright      # bir kez
node test/e2e/run.js                  # A–Y senaryolarının hepsi (O: sistem kontrolü ve seminere hazırla, U: görseller, özet, kayıt, faaliyet raporu, V: salon modu ve yarışma, W: çalışan modeli bulma ve kuyruk, X: menü, dönemler, toplu rapor, hazırlık kontrolü, afiş, açılış geçişi, Y: yedekleme)
node test/e2e/run.js A,B,N            # seçilen senaryolar
SEMINER_TEST_PDF=/yol/takvim.pdf node test/e2e/run.js   # I senaryosu (yeni dönem sihirbazı) gerçek bir dönem PDF’i ister; verilmezse atlanır
```

Sayfa (`renderer/index.html`, `renderer/app.js`) pilot sayfadan `tools/make-renderer.py` ile üretilir: girdi `pilot/` klasörüdür, çıktı `renderer/`. `host-shim.js`, `host-speech.js`, `host-prep.js`, `host-salon.js`, `host-rapor.js`, `host-look.js`, `host-diag.js`, `host-menu.js` ve `hostui.*` elle yazılmıştır ve üretimde dokunulmaz.

## Dağıtmadan önce yapılacaklar

- **Kimlik:** `package.json` içinde `build.appId` (`tr.seminer.asistani`), `author` ve `license` kendi bilgilerinizle değişmeli.
- **Simge:** `build/icon.png` (1024×1024) masaüstü, görev çubuğu ve kurulum simgesidir; `renderer/simge.png` program içinde görünen hâlidir. İkisi de proje sahibinin verdiği Ülkü Ocakları amblemidir; amblem kurumuna aittir, programı dağıtmadan önce kullanım izni alınmalıdır. Başka kurumlara dağıtırken bu iki dosyayı değiştirin. Windows eski simgeyi bir süre önbellekte tutabilir; bilgisayarı yeniden başlatınca yenilenir.
- **İmzalama:** Kurulum programları imzasız üretilir. Windows’ta SmartScreen, macOS’ta Gatekeeper uyarı verir. Yaygın dağıtım için Windows kod imzalama sertifikası ve Apple Developer hesabı (imzalama + noter onayı) gerekir; iş akışındaki yorum satırları hangi gizli değerlerin tanımlanacağını gösterir. Apple Silicon (arm64) üzerinde imzasız uygulama açılmayabilir; en azından geçici imza gerekir.
- **Yerleşik içerik:** Bu sürümde 2026–2027 güz dönemi yerleşik gelir (`seed/packages` içindeki hazır paketler, `renderer/seminer-pdf.json` ve sayfadaki takvim). Bu içerik dönem PDF’inden türetilmiştir. Başka kurumlara dağıtacaksanız bunun kullanım iznini ve istenip istenmediğini gözden geçirin; içeriksiz (boş) bir sürüm bu sürümde ayrı bir seçenek olarak hazır değildir.
- **Güncelleme:** Otomatik güncelleme yoktur; yeni sürümü kurulum programıyla yeniden dağıtın. Kayıtlar kurulumdan bağımsız klasörde durduğu için üzerine kurulumda korunur ve kaldırırken silinmez.

## Mimari ve güvenlik özeti

- `core/` saf Node katmanıdır (Electron’a bağlı değil): dosya tabanlı kayıt, ayarlar, şifreli anahtar kasası, OpenAI ve Gemini bağdaştırıcıları, video doğrulama, yerel sunucu. Hem Electron ana süreci hem testler aynı kodu kullanır.
- `electron/` ana süreç, ön yükleme betiği ve güvenlik sertleştirmesidir. Pencere `contextIsolation`, `sandbox` ve `nodeIntegration:false` ile açılır; sayfa yalnızca `window.host` üzerinden (rpc, kayıt değişikliği, dış bağlantı, PDF kaydetme) konuşur ve API anahtarını hiç görmez.
- Sayfa `http://127.0.0.1:47821/` adresinden sıkı bir CSP ile sunulur (satır içi betik, `eval` ve dış ağ kapalı; yalnızca YouTube çerçevelenebilir). Başka Host başlıkları (DNS yeniden bağlama) 421, GET/HEAD dışındaki yöntemler 405 ile reddedilir.
- Dış bağlantılar yalnızca `https://` ve genel adreslere açılır; mikrofon izni yalnızca bu uygulamanın kendi adresine ve yalnızca ses için verilir.
- Tek kopya kilidi vardır; ikinci kez açılırsa mevcut pencere öne gelir.

## Bilinen sınırlar ve denenmemiş olanlar

Bu sürüm geliştirme ortamında yalnızca **sahte sağlayıcı sunucularıyla** sınanmıştır. Aşağıdakiler gerçek ortamda ilk kullanımda doğrulanmalıdır:

- Gerçek OpenAI ve Gemini çağrıları (model adları, JSON kipi, web araması aracı, ses tanıma), gerçek Gemini konuşma sentezi (belgelerdeki istek biçimi sahte sunucuyla sınandı; yedek yol da vardır).
- Gerçek Electron penceresi: ana süreç ve ön yükleme betiği yalnızca sahte Electron nesneleriyle sınandı; gerçek Windows/macOS üzerinde açılış, menü, mikrofon izni ve yazı tipleri elle denenmeli.
- Kurulum programları ve GitHub Actions üretimi, imzalama/noter onayı.
- Seçilen logonun Windows kısayoluna uygulanması (sahte kısayol nesneleriyle sınandı).
- Sohbet sözleri dışındaki konu dışı soruların ayırt edilmesi yapay zekânın kararıdır; sahte cevaplarla sınandı, gerçek sorularla denenmeli.
- Wikimedia görsel araması gerçek arşive karşı denenmedi (belgelerdeki cevap biçimini taklit eden sunucuyla sınandı); gerçek yazıcı, PDF kaydetme penceresi, F11 ve sunum kumandası da elle denenmeli.
- YouTube gömme (Hata 153) Electron içinde ve Referer ayarı gerçek YouTube’a karşı denenmedi.
- Gerçek mikrofon ve gürültülü odada konuşma sonu algılama (sabit eşik: 0,015). Sistem kontrolündeki mikrofon denemesi de aynı eşiği kullanır; gerçek mikrofonlarda ayarlanmadı.
- *Seminere hazırla* ve *Sistem kontrolü* yalnızca sahte sunucularla sınandı: gerçek Gemini sesinin süresi, dosya boyutu (24 kHz WAV, dakikada yaklaşık 2,9 MB) ve ücreti ile hız sınırına ne sıklıkla takılacağı gerçek kullanımda görülmelidir.
- Sabit kapı (47821) doluysa uygulama rastgele bir kapıya geçer; bu durumda tarayıcı tercihleri (ses, hız, seçili dönem) kaybolabilir. Kayıtlar etkilenmez.
- Sayfanın “Literata” yazı tipi gömülü değildir; yoksa Georgia kullanılır.
- Cihaz sesi (`speechSynthesis`) Windows/macOS’ta kurulu Türkçe sese bağlıdır; Electron’da Edge’in “doğal” sesleri bulunmaz. Bu yüzden bulut sesi önerilir.

## Dizin yapısı

```
core/       çekirdek (kayıt, ayarlar, anahtarlar, yapay zekâ, video, yerel sunucu)
electron/   ana süreç, ön yükleme, güvenlik yardımcıları
renderer/   sayfa (üretilmiş) + köprü, ayar ve renk ekranları, simge (elle)
pilot/      sayfanın üretim girdisi
seed/       yerleşik dönemin hazır paketleri
tools/      sayfa ve tohum üreticileri
test/       birim testleri, sahte sağlayıcı, uçtan uca senaryolar
build/      simge ve macOS yetkileri
.github/    kurulum programı iş akışı
```
