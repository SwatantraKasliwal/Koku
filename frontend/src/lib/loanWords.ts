import type { LoanKind } from './types.ts';

// How lending and borrowing is written, by language. "…" stands for anything between
// two parts ("paid … back"). The longest phrase found on a line decides, so list the
// longer form wherever it means something else: "geliehen" / "geliehen an".
// Accents and case don't matter.

type Phrases = Record<LoanKind, string>;

/**
 * Everyday words for moving money. They tell of a loan only when a person is named with
 * them ("sent 500 to Rahul"), and not for a bill or a salary: see weakFits in loans.ts.
 */
const WEAK: Phrases = {
  lent: `sent, sent to, sent … to, transferred, transferred to, transferred … to, transfer … to, given, given … to, give … to, loan … to, advance to, advance … to,
    credit to, credit … to, credited … to, paid for, paid … for, received … from me`,
  borrowed: `took, need to give, need to give … to, have to give, have to give … to, must give … to, to give … to, need to pay, need to pay … to, have to pay, have to pay … to,
    loan … from, credit from, credit … from, advance from, advance … from, debt … to`,
  got_back: `received from, received … from, recieved from, recieved … from, got from, got … from, paid me, paid … to me`,
  paid_back: `paid, paid to, paid … to`,
};

const LANGUAGES: Record<string, Phrases> = {
  english: {
    lent: `lent, lend, lending, lended, lented, lent out, loned, handed … to, advanced … to, gave … on credit, borowed from me, borrowed by,
      owes us, has to give me, have to give me, needs to give me, will give me, should give me, must give me, has to pay me, have to pay me, needs to pay me, will pay me,
      should pay me, has to return me, will return me, yet to pay me, yet to give me, pending from, due from, balance from, to take from, need to take from, have to take from, have to get from, need to get from, lent to, lend to, loaned, loaned to, loan to, loan given, gave loan, gave … loan, gave … as loan, given loan,
      gave, gave to, given to, advanced to, gave advance, owes me, owe me, owed by, owes, to receive from, yet to receive from, to get from, to collect from,
      receivable from, receivable, borrowed from me, borrowed … from me, took … from me, iou from, spotted, fronted`,
    borrowed: `borrowed, borrow, borrowing, borowed, borrwed, borrowd, barrowed, borow, took … on credit, sent me, transferred me, gave me, gave … to me, sent … to me, transferred … to me, handed me,
      debt to, need to return, have to return, must return, need to repay, have to repay, yet to pay to, pending to, borrowed from, loan from, loan taken, took loan, took a loan, took … loan, taken loan, took … from, taken from,
      owe, i owe, owed to, owing to, payable to, payable, to pay back, need to pay back, have to pay back, must pay back, lent me, loaned me, lent … to me,
      gave me … loan, gave me … as loan, in debt to, indebted to, iou to, iou`,
    got_back: `got back, recieved back, recieved … back, collected … from, recovered … from, returned … by, repaid … by, got … back, received back, received … back, paid me back, paid me … back, paid … back to me, repaid me, returned me, returned my,
      returned … to me, gave me back, gave me … back, gave … back to me, repaid by, returned by, recovered from, recovered, collected from, settled by, cleared by`,
    paid_back: `paid back, paid … back, paid back to, repaid, repaid to, repay, repayment, repayment to, returned, returned to, returned … to, gave back, gave … back,
      settled with, settled … with, settled up with, repaid … loan, returned … loan, paid … loan, cleared loan, cleared … loan, cleared debt, cleared dues, paid off, loan paid, loan repaid`,
  },
  hindiRoman: {
    lent: `udhar diya, udhar diye, udhar di, udhar … diya, udhar … diye, udhar … di, udhaar diya, udhaar diye, udhaar … diya, udhaar … diye, udhari di, udhaari di,
      udhar de diya, udhar de diye, udhar dena, karz diya, karz … diya, karza diya, karja diya, karja … diya, qarz diya, loan diya, loan … diya,
      mujhse … udhar, mujse … udhar, mujhse … udhaar, se lena hai, se lene hai, se lene hain, ko … diya, ko … diye, ko … de diye, ko diye`,
    borrowed: `udhar liya, udhar liye, udhar li, udhar … liya, udhar … liye, udhaar liya, udhaar liye, udhaar … liya, udhaar … liye, udhari li, udhar le liya, udhar lena,
      karz liya, karz … liya, karza liya, karja liya, karja … liya, qarz liya, loan liya, loan … liya,
      mujhe … udhar diya, mujhe … udhar diye, mujhe … udhaar diya, mujhe … udhaar diye, ko dena hai, ko dene hai, ko dene hain, ko … dena hai, ko … dene hai, se … liya, se … liye, se liye`,
    got_back: `wapas mila, wapas mile, wapas mil gaye, wapas aaya, wapas aaye, wapas liya, wapas liye, wapis mila, wapis mile, vapas mila, vapas mile, vapis mile,
      ne … wapas diya, ne … wapas diye, ne … wapas kiya, ne … wapas kiye, ne … wapis diye, ne … wapis kiye, ne … vapas diye, ne … vapas kiye,
      ne … lautaya, ne … lautaye, ne … lauta diye, ne … chukaya, ne … chukaye`,
    paid_back: `wapas diya, wapas diye, wapas kiya, wapas kiye, wapas kar diya, wapas kar diye, wapis diya, wapis diye, wapis kiya, wapis kiye, vapas diya, vapas diye, vapas kiye,
      ko … wapas diye, ko … wapas diya, ko … wapas kiye, ko … wapis diye, ko … wapis kiye, ko … vapas diye, lautaya, lautaye, lauta diya, lauta diye, ko … lautaye, ko … lautaya,
      karz chukaya, karja chukaya, udhar chukaya, udhaar chukaya, chukaya, chukaye`,
  },
  hindi: {
    lent: `उधार दिया, उधार दिए, उधार दिये, उधार दी, उधार … दिया, उधार … दिए, उधार … दिये, कर्ज दिया, कर्ज … दिया, कर्ज़ दिया, मुझसे … उधार, से लेने हैं, को … दिए, को … दिये, को … दिया`,
    borrowed: `उधार लिया, उधार लिए, उधार लिये, उधार ली, उधार … लिया, उधार … लिए, उधार … लिये, कर्ज लिया, कर्ज … लिया, कर्ज़ लिया, मुझे … उधार दिया, मुझे … उधार दिए, मुझे … उधार दिये, को देने हैं, को … देने हैं, से … लिए, से … लिये, से … लिया`,
    got_back: `वापस मिला, वापस मिले, वापस आए, वापस आये, वापस लिए, ने … वापस दिया, ने … वापस दिए, ने … वापस दिये, ने … वापस किए, ने … वापस किये, ने … लौटाया, ने … लौटाए, ने … लौटाये`,
    paid_back: `वापस दिया, वापस दिए, वापस दिये, वापस किया, वापस किए, वापस किये, को … वापस दिए, को … वापस दिये, को … वापस किए, लौटाया, लौटाए, लौटाये, को … लौटाए, कर्ज चुकाया, उधार चुकाया`,
  },
  marathi: {
    lent: `उसने दिले, उधार दिले, उधारी दिली, उधार … दिले, usne dile, usane dile, udhar dile, udhar … dile`,
    borrowed: `उसने घेतले, उधार घेतले, उधारी घेतली, उधार … घेतले, usne ghetle, usane ghetle, udhar ghetle, udhar … ghetle`,
    got_back: `परत मिळाले, परत आले, मला परत दिले, मला … परत दिले, parat milale, parat aale, mala parat dile, mala … parat dile`,
    paid_back: `परत केले, परत दिले, कर्ज फेडले, parat kele, parat dile`,
  },
  gujarati: {
    lent: `ઉધાર આપ્યા, ઉધાર આપ્યો, ઉછીના આપ્યા, ઉધાર … આપ્યા, udhar aapya, udhar apya, uchina aapya, uchina apya`,
    borrowed: `ઉધાર લીધા, ઉછીના લીધા, ઉધાર … લીધા, udhar lidha, uchina lidha`,
    got_back: `પાછા મળ્યા, પાછા આવ્યા, pacha malya, pacha aavya`,
    paid_back: `પાછા આપ્યા, પાછા આપી દીધા, pacha aapya, pacha apya`,
  },
  bengali: {
    lent: `ধার দিয়েছি, ধার দিলাম, ধার দিয়েছিলাম, ধার … দিলাম, ধার … দিয়েছি, dhar dilam, dhar diyechi, dhar diechi`,
    borrowed: `ধার নিয়েছি, ধার নিলাম, ধার নিয়েছিলাম, ধার … নিলাম, ধার … নিয়েছি, dhar nilam, dhar niyechi, dhar niechi`,
    got_back: `ফেরত পেয়েছি, ফেরত পেলাম, ফেরত দিয়েছে, ferot pelam, ferot peyechi, ferot diyeche`,
    paid_back: `ফেরত দিয়েছি, ফেরত দিলাম, শোধ করেছি, শোধ করলাম, ferot dilam, ferot diyechi, shodh korlam`,
  },
  punjabi: {
    lent: `ਉਧਾਰ ਦਿੱਤੇ, ਉਧਾਰ ਦਿੱਤਾ, ਉਧਾਰ … ਦਿੱਤੇ, udhar ditte, udhar ditta, udhaar ditte`,
    borrowed: `ਉਧਾਰ ਲਏ, ਉਧਾਰ ਲਿਆ, ਉਧਾਰ … ਲਏ, udhar laye, udhar leya, udhaar laye`,
    got_back: `ਵਾਪਸ ਮਿਲੇ, ਵਾਪਸ ਆਏ, wapas mil gaye`,
    paid_back: `ਵਾਪਸ ਕੀਤੇ, ਵਾਪਸ ਦਿੱਤੇ, wapas ditte, wapas kitte`,
  },
  urdu: {
    lent: `ادھار دیا, ادھار دیے, ادھار … دیے, قرض دیا, قرض دیے`,
    borrowed: `ادھار لیا, ادھار لیے, ادھار … لیے, قرض لیا, قرض لیے`,
    got_back: `واپس ملا, واپس ملے`,
    paid_back: `واپس دیا, واپس دیے, واپس کیا, واپس کیے`,
  },
  tamil: {
    lent: `கடன் கொடுத்தேன், கடன் குடுத்தேன், கடன் … கொடுத்தேன், kadan koduthen, kadan kuduthen, kadan … koduthen, kadan … kuduthen`,
    borrowed: `கடன் வாங்கினேன், கடன் … வாங்கினேன், kadan vanginen, kadan vaanginen, kadan … vanginen`,
    got_back: `திரும்ப வாங்கினேன், திரும்ப கிடைத்தது, திருப்பி கொடுத்தான், திருப்பி கொடுத்தார், thirumba vanginen, thiruppi koduthan, thiruppi koduthar`,
    paid_back: `திருப்பி கொடுத்தேன், கடன் அடைத்தேன், thiruppi koduthen, thirupi koduthen, kadan adaithen`,
  },
  telugu: {
    lent: `అప్పు ఇచ్చాను, అప్పు ఇచ్చా, అప్పు … ఇచ్చాను, appu ichanu, appu icha, appu … ichanu`,
    borrowed: `అప్పు తీసుకున్నాను, అప్పు తీసుకున్నా, అప్పు … తీసుకున్నాను, appu teesukunnanu, appu teesukunna, appu tisukunna`,
    got_back: `తిరిగి ఇచ్చాడు, తిరిగి ఇచ్చింది, తిరిగి వచ్చాయి, tirigi ichadu, tirigi ichindi, tirigi vachayi`,
    paid_back: `తిరిగి ఇచ్చాను, అప్పు తీర్చాను, tirigi ichanu, appu teerchanu`,
  },
  kannada: {
    lent: `ಸಾಲ ಕೊಟ್ಟೆ, ಸಾಲ … ಕೊಟ್ಟೆ, saala kotte, sala kotte`,
    borrowed: `ಸಾಲ ತೆಗೆದುಕೊಂಡೆ, ಸಾಲ ತಗೊಂಡೆ, saala tagonde, sala tagonde`,
    got_back: `ವಾಪಸ್ ಬಂತು, ವಾಪಸ್ ಕೊಟ್ಟರು, vaapas bantu`,
    paid_back: `ವಾಪಸ್ ಕೊಟ್ಟೆ, ಸಾಲ ತೀರಿಸಿದೆ, vaapas kotte, saala teeriside`,
  },
  malayalam: {
    lent: `കടം കൊടുത്തു, കടം … കൊടുത്തു, kadam koduthu`,
    borrowed: `കടം വാങ്ങി, കടം … വാങ്ങി, kadam vangi, kadam vaangi`,
    got_back: `തിരികെ കിട്ടി, തിരിച്ചു കിട്ടി, thirike kitti, thirichu kitti`,
    paid_back: `തിരികെ കൊടുത്തു, തിരിച്ചു കൊടുത്തു, thirike koduthu, thirichu koduthu`,
  },
  nepali: {
    lent: `सापटी दिएँ, सापट दिएँ, ऋण दिएँ, sapati diye, sapat diye`,
    borrowed: `सापटी लिएँ, सापट लिएँ, ऋण लिएँ, sapati liye, sapat liye`,
    got_back: `फिर्ता पाएँ, firta paye`,
    paid_back: `फिर्ता दिएँ, ऋण तिरेँ, firta diye`,
  },
  spanish: {
    lent: `presté, he prestado, prestado a, presté a, le presté, préstamo a, me debe, me deben`,
    borrowed: `pedí prestado, pedí prestados, tomé prestado, me prestó, me prestaron, prestado de, préstamo de, debo, le debo`,
    got_back: `me devolvió, me devolvieron, me pagó la deuda, devuelto por`,
    paid_back: `devolví, le devolví, he devuelto, devuelto a, pagué la deuda, saldé`,
  },
  portuguese: {
    lent: `emprestei, emprestado para, emprestado ao, empréstimo para, me deve, me devem`,
    borrowed: `peguei emprestado, peguei … emprestado, pedi emprestado, pedi … emprestado, me emprestou, me emprestaram, emprestado de, emprestado do, emprestado da, empréstimo de, devo`,
    got_back: `me devolveu, me devolveram, me pagou de volta`,
    paid_back: `devolvi, paguei de volta, paguei a dívida, quitei`,
  },
  french: {
    lent: `prêté, prêté à, prêt à, avancé à, me doit, me doivent`,
    borrowed: `emprunté, emprunté à, m'a prêté, m’a prêté, m'ont prêté, je dois, prêt de`,
    got_back: `m'a remboursé, m’a remboursé, m'a rendu, m’a rendu, remboursé par`,
    paid_back: `remboursé, remboursé à, ai rendu, rendu à`,
  },
  german: {
    lent: `verliehen, geliehen an, ausgeliehen an, verborgt, schuldet mir, schulden mir`,
    borrowed: `geliehen, geliehen von, ausgeliehen von, geborgt, ich schulde, schulde, von … geliehen`,
    got_back: `zurückbekommen, zurückerhalten, hat … zurückgezahlt, hat … zurückgegeben, mir … zurückgezahlt`,
    paid_back: `zurückgezahlt, zurückgegeben, zurückbezahlt, habe … zurückgezahlt`,
  },
  italian: {
    lent: `prestato, ho prestato, prestato a, prestati a, mi deve, mi devono`,
    borrowed: `preso in prestito, preso … in prestito, in prestito da, mi ha prestato, devo a, gli devo, le devo`,
    got_back: `mi ha restituito, mi ha ridato, mi hanno restituito, restituito da`,
    paid_back: `restituito, ho restituito, restituito a, ho ridato`,
  },
  dutch: {
    lent: `uitgeleend, uitgeleend aan, geleend aan, is mij … schuldig`,
    borrowed: `geleend, geleend van, schuldig aan, ik ben … schuldig`,
    got_back: `teruggekregen, terugontvangen, heeft … terugbetaald`,
    paid_back: `terugbetaald, teruggegeven, terugbetaald aan`,
  },
  nordic: {
    lent: `lånade ut, lånat ut, utlånat, lånte ut, lånt ut, utlånt, lånte … ut, lånade … ut, udlånt, udlånte, skylder meg, skylder mig, är skyldig mig`,
    borrowed: `lånade, lånade av, lånat av, lånte, lånte av, lånte af, lånt af, jeg skylder, jag är skyldig, otin lainaa, lainasin`,
    got_back: `fick tillbaka, fick … tillbaka, fikk tilbake, fikk … tilbake, fik tilbage, fik … tilbage, sain takaisin`,
    paid_back: `betalade tillbaka, betalade … tillbaka, betalte tilbake, betalte … tilbake, betalte tilbage, betalte … tilbage, maksoin takaisin, annoin takaisin`,
  },
  polish: {
    lent: `pożyczyłem, pożyczyłam, jest mi winien, jest mi winna, wisi mi`,
    borrowed: `pożyczyłem od, pożyczyłam od, pożyczyłem … od, pożyczyłam … od, jestem winien, jestem winna`,
    got_back: `oddał mi, oddała mi, zwrócił mi, zwróciła mi`,
    paid_back: `oddałem, oddałam, spłaciłem, spłaciłam, zwróciłem, zwróciłam`,
  },
  czechSlovak: {
    lent: `půjčil jsem, půjčila jsem, požičal som, požičala som, dluží mi, dlhuje mi`,
    borrowed: `půjčil jsem si, půjčila jsem si, požičal som si, požičala som si, dlužím, dlhujem`,
    got_back: `vrátil mi, vrátila mi`,
    paid_back: `vrátil jsem, vrátila jsem, vrátil som, vrátila som, splatil jsem`,
  },
  romanian: {
    lent: `i-am împrumutat, împrumutat lui, îmi datorează`,
    borrowed: `am împrumutat de la, împrumutat de la, m-am împrumutat, datorez`,
    got_back: `mi-a returnat, mi-a dat înapoi, mi-a înapoiat`,
    paid_back: `am returnat, am dat înapoi, i-am returnat`,
  },
  hungarian: {
    lent: `kölcsönadtam, kölcsön adtam, tartozik nekem`,
    borrowed: `kölcsönkértem, kölcsön kértem, kölcsönvettem, tartozom`,
    got_back: `visszakaptam, megadta`,
    paid_back: `visszaadtam, visszafizettem, megadtam`,
  },
  greek: {
    lent: `δάνεισα, μου χρωστάει, μου χρωστάνε`,
    borrowed: `δανείστηκα, χρωστάω, χρωστώ, μου δάνεισε`,
    got_back: `μου επέστρεψε, μου έδωσε πίσω`,
    paid_back: `επέστρεψα, ξεπλήρωσα, έδωσα πίσω`,
  },
  turkish: {
    lent: `borç verdim, borç … verdim, ödünç verdim, ödünç … verdim, bana borçlu`,
    borrowed: `borç aldım, borç … aldım, ödünç aldım, ödünç … aldım, borçluyum`,
    got_back: `geri aldım, geri verdi, geri ödedi, borcunu ödedi`,
    paid_back: `geri ödedim, geri verdim, borcumu ödedim`,
  },
  russian: {
    lent: `одолжил, одолжила, дал в долг, дала в долг, дал … в долг, дала … в долг, дал взаймы, должен мне, должна мне`,
    borrowed: `занял, заняла, занял у, заняла у, одолжил у, одолжила у, взял в долг, взяла в долг, взял … в долг, взял взаймы, я должен, я должна`,
    got_back: `вернул мне, вернула мне, мне вернул, мне вернула, вернули долг, отдал мне, отдала мне`,
    paid_back: `вернул, вернула, вернул долг, вернула долг, отдал долг, отдала долг, погасил долг`,
  },
  ukrainian: {
    lent: `позичив, позичила, дав у борг, дала в борг, винен мені, винна мені`,
    borrowed: `позичив у, позичила у, взяв у борг, взяла в борг, я винен, я винна`,
    got_back: `повернув мені, повернула мені`,
    paid_back: `повернув, повернула, повернув борг, повернула борг`,
  },
  arabic: {
    lent: `أقرضت, أسلفت, سلفت, دينت, مدين لي, عليه لي`,
    borrowed: `اقترضت, استلفت, تسلفت, استدنت, أخذت سلفة, أخذت قرض, أنا مدين`,
    got_back: `أعاد لي, رجع لي, رد لي, سدد لي, استرجعت, استرددت`,
    paid_back: `سددت, أعدت, رجعت, رددت`,
  },
  persian: {
    lent: `قرض دادم, قرض … دادم, به من بدهکار`,
    borrowed: `قرض گرفتم, قرض … گرفتم, بدهکارم`,
    got_back: `پس گرفتم, پس داد`,
    paid_back: `پس دادم`,
  },
  hebrew: {
    lent: `הלוויתי, הלויתי, חייב לי, חייבת לי`,
    borrowed: `לוויתי, לויתי, אני חייב, אני חייבת`,
    got_back: `החזיר לי, החזירה לי`,
    paid_back: `החזרתי`,
  },
  indonesianMalay: {
    lent: `meminjamkan, pinjamkan, kasih pinjam, pinjemin, hutang saya dari, berutang kepada saya, berhutang dengan saya`,
    borrowed: `pinjam, meminjam, pinjam dari, pinjam … dari, pinjem, hutang, utang, ngutang, berhutang, saya hutang`,
    got_back: `dikembalikan, dibayar balik, bayar balik ke saya, sudah dibalikin`,
    paid_back: `mengembalikan, kembalikan, bayar balik, bayar hutang, bayar utang, pulangkan, lunasi`,
  },
  filipino: {
    lent: `pinahiram, nagpahiram, nagpautang, pinautang, may utang sa akin, utang ni`,
    borrowed: `humiram, hiniram, nangutang, umutang, inutang, utang ko`,
    got_back: `binayaran ako, ibinalik sa akin, nagbayad na si`,
    paid_back: `binayaran ko, ibinalik ko, nagbayad ng utang, nagbayad ako ng utang`,
  },
  vietnamese: {
    lent: `cho mượn, cho vay, cho … mượn, cho … vay, nợ tôi`,
    borrowed: `mượn của, mượn tiền, đi mượn, vay của, vay tiền, đi vay, tôi nợ`,
    got_back: `trả lại tôi, trả tôi, trả nợ cho tôi`,
    paid_back: `trả lại, đã trả, trả nợ`,
  },
  swahili: {
    lent: `nilikopesha, nimemkopesha, nilimkopesha, ananidai deni, nimekopesha`,
    borrowed: `nilikopa, nimekopa, nadaiwa, ninadaiwa`,
    got_back: `amenilipa, alinilipa, amerudisha`,
    paid_back: `nimelipa deni, nililipa deni, nimerudisha`,
  },
  thai: {
    lent: `ให้ยืม, ให้กู้, ติดเงินฉัน, ติดหนี้ฉัน`,
    borrowed: `ยืม, ยืมเงิน, กู้เงิน, ติดหนี้, เป็นหนี้`,
    got_back: `คืนเงินให้ฉัน, ได้เงินคืน, ได้คืน`,
    paid_back: `คืนเงิน, คืนเงินให้, ใช้หนี้`,
  },
  chinese: {
    lent: `借给, 借給, 借出, 欠我, 借钱给, 借錢給`,
    borrowed: `借了, 借入, 向 … 借, 跟 … 借, 向 … 借了, 跟 … 借了, 借钱, 借錢, 我欠, 欠`,
    got_back: `还我, 還我, 还给我, 還給我, 还了我, 還了我, 收回`,
    paid_back: `还给, 還給, 还了, 還了, 还款, 還款, 还钱, 還錢, 还清, 還清`,
  },
  japanese: {
    lent: `貸した, 貸しました, 貸し, 貸す, 貸してる, 貸している`,
    borrowed: `借りた, 借りました, 借り, 借りる, 借りてる, 借金`,
    got_back: `返してもらった, 返してもらいました, 返ってきた, 返金された`,
    paid_back: `返した, 返しました, 返済, 返済した`,
  },
  korean: {
    lent: `빌려줬, 빌려주, 빌려준, 빌려줌, 꿔줬, 꿔준`,
    borrowed: `빌렸, 빌린, 빌림, 빌려왔, 꿨`,
    got_back: `돌려받, 되돌려받`,
    paid_back: `갚았, 갚음, 갚은, 돌려줬, 돌려줌`,
  },
};

/** Accents, case and lookalike letters out of the way; digits of every script as 0–9. */
export function fold(s: string): string {
  return s.normalize('NFKC').toLowerCase()
    .replace(/\p{Nd}/gu, d => {
      let zero = d.codePointAt(0)!;
      const n = zero;
      // A script's ten digits sit together, so 0 is at most nine places back.
      while (n - zero < 9 && /\p{Nd}/u.test(String.fromCodePoint(zero - 1))) zero--;
      return String(n - zero);
    })
    .normalize('NFD').replace(/[\u0300-\u036f\u064b-\u0655]/g, '').normalize('NFC')
    .replace(/[łøđıßæœ’‘]/g, c => ({ ł: 'l', ø: 'o', đ: 'd', ı: 'i', ß: 'ss', æ: 'ae', œ: 'oe' })[c] ?? "'");
}

export interface Phrase { kind: LoanKind; /** Needs a person beside it to count. */ weak?: boolean; find: RegExp; length: number; parts: string[] }

/** Written without spaces between words, so a phrase may sit anywhere. */
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/u;
/** Words end where they are listed. Other scripts may add an ending. */
const EXACT_END = /[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}]$/u;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ +/g, '\\s+');

export const PHRASES: Phrase[] = [...Object.values(LANGUAGES), WEAK]
  .flatMap(l => (Object.entries(l) as [LoanKind, string][]).flatMap(([kind, list]) => list.split(',').map(p => ({ kind, weak: l === WEAK, parts: p.split('…').map(x => fold(x).trim().replace(/\s+/g, ' ')) }))))
  .map(({ kind, weak, parts }) => {
    const one = (p: string) => (UNSPACED.test(p) ? escape(p) : `(?<![\\p{L}\\p{M}\\p{N}])${escape(p)}${EXACT_END.test(p) ? '(?![\\p{L}\\p{M}])' : ''}`);
    return { kind, weak, parts, length: parts.join('').length + (parts.length - 1) / 2, find: new RegExp(parts.map(one).join('.*?'), 'u') };
  })
  .sort((a, b) => b.length - a.length);
