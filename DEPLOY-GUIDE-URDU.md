# RAK Downloader Suite — Deploy Guide (Urdu)

Yeh guide bilkul wohi steps hain jin se site live aur working hogi.
Code pehle se fix aur test ho chuka hai. Tumhein sirf 3 hisay karne hain:

1. Fixed code GitHub par upload karna
2. Backend Koyeb par deploy karna (muft, baghair card)
3. Frontend Cloudflare Pages par dobara upload karna

Sirf woh videos download karo jin ke rights ya permission tumhare paas hon.

---

## Hisa 1: Fixed code GitHub par upload karo

1. `rak-downloader-suite-fixed.zip` download karke unzip karo.
2. Browser mein apna repo kholo: https://github.com/rehanalikhan79/rak-downloader-suite
3. **Add file → Upload files** par click karo.
4. Unzip kiye hue folder ke andar ki tamam cheezein drag karke upload area mein chhoro:
   - `backend` folder
   - `frontend` folder
   - `Dockerfile`, `render.yaml`, `README.md`, `.gitignore`, `DEPLOY-GUIDE-URDU.md`
5. Neeche **Commit changes** par click karo.
6. Repo mein check karo ke `frontend` folder ke andar `_worker.js` file nazar aa rahi hai. Yeh nayi file site ko backend se jorti hai.

## Hisa 2: Backend Koyeb par deploy karo

1. https://www.koyeb.com kholo → **Sign up** → **Continue with GitHub** → apne GitHub se authorize karo.
2. Dashboard mein **Create Web Service** par click karo.
3. **GitHub** chuno, phir repo **rehanalikhan79/rak-downloader-suite** select karo. Branch: `main`.
4. Builder mein **Dockerfile** chuno (repo ke root wali Dockerfile khud mil jayegi).
5. Yeh settings rakho:
   - Service name: `rak-downloader-api`
   - Region: Frankfurt ya Washington DC (jo free mein mile)
   - Instance: **Free / Nano** (512 MB RAM wala)
   - Port: `8000`
   - Environment variables (2 add karo):
     - `MAX_CONCURRENT_DOWNLOADS` = `2`
     - `MAX_FILESIZE_MB` = `400`
   - Health check path agar poochay to: `/api/health`
6. **Deploy** par click karo. Build mein chand minute lag sakte hain.
7. Deploy mukammal honay par service ka URL milega, is tarah ka:
   `https://rak-downloader-api-xxxx.koyeb.app`
   Yeh URL copy kar lo — aglay hisay mein chahiye hoga.
8. Test: browser mein `<tumhara-backend-URL>/api/health` kholo.
   Sahi jawab yeh aana chahiye: `{"status":"online","ok":true,"service":"RAK Downloader Suite"}`
   Pehli dafa khulne mein takreeban 1 minute lag sakta hai kyun ke free server so jata hai. Thora intezar karke dobara kholo.

**Card wali warning:** Agar Koyeb kahin credit card ya payment maangay to wahin ruk jao aur mujhe message kar do. Koi card mat do. Phir hum doosra tareeqa use karenge.

### Agar Koyeb na chale: Render (doosra option)

1. https://render.com → sign up → **New → Web Service**.
2. **Public Git repository** mein repo ka URL paste karo: `https://github.com/rehanalikhan79/rak-downloader-suite`
3. Runtime: **Docker**, Plan: **Free**.
4. Environment variables wohi 2 add karo jo upar likhe hain.
5. **Create Web Service** → deploy ke baad URL milega `https://rak-downloader-suite.onrender.com` jaisa. Us par `/api/health` test karo.
   Note: Render kabhi $1 card verification maangta hai. Agar maangay aur tum card nahi dena chahte to ruk jao aur mujhe batao.

## Hisa 3: Frontend Cloudflare Pages par upload karo

Backend ka URL milne ke baad 2 tareeqay hain:

### Tareeqa A (asaan tareen — mujh se karwao)

Backend URL mujhe chat mein bhej do. Mein tumhein ready-made frontend zip bana kar dunga jis mein backend URL pehle se laga hoga. Tumhein sirf woh zip Cloudflare par upload karni hogi (neeche walay steps).

### Tareeqa B (khud karo)

1. `frontend` folder mein `_worker.js` file kholo.
2. Is line mein apna backend URL likho:
   `const FALLBACK_BACKEND_ORIGIN = "https://rak-downloader-api-xxxx.koyeb.app";`
   (URL ke aakhir mein `/` mat lagao.)
3. `frontend` folder ki 6 files ko zip karo. **Zip ke andar files seedhi root mein hon, koi folder andar na ho:**
   `index.html`, `styles.css`, `app.js`, `manifest.json`, `sw.js`, `_worker.js`
4. Cloudflare dashboard kholo → **Workers & Pages** → project **rak-downloader-suite**.
5. **Create deployment** (ya Upload assets) → apni zip upload karo → **Deploy**.
6. Deploy ke baad site kholo: https://rak-downloader-suite.pages.dev/

### Sirf apne browser mein test karna ho to

Site kholo, upar walay **ONLINE/OFFLINE** pill par click karo, backend URL paste karke **SAVE** karo.
Note: yeh sirf tumhare browser mein chalta hai. Sab visitors ke liye Tareeqa A ya B zaroori hai.

## Hisa 4: Live test

1. Site kholo. Upar wala pill pehle **CHECKING** dikhayega, phir **ONLINE** ho jana chahiye. Free server soya ho to 1 minute lag sakta hai — page refresh kar lo.
2. Yeh test link paste karke **ANALYZE** dabao (yeh ek muft CC0 test video hai):
   `https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4`
3. Preview aana chahiye. Phir **DOWNLOAD** dabao — MP4 file download honi chahiye, koi text wala page nahi khulna chahiye.
4. Phir apni kisi video se test karo jis ki permission tumhare paas ho.

## Aam masail aur un ka hal

- **Pill OFFLINE rehta hai:** Backend URL ghalat hai ya backend soya hua hai. `<backend-URL>/api/health` khol kar dekho. Jawab na aaye to Koyeb dashboard mein service logs dekho aur mujhe batao.
- **ANALYZE par error aata hai:** Error ka message parho — ab site saaf wajah batati hai. Woh message mujhe bhej do, mein hal bata dunga.
- **YouTube link fail hota hai:** Kabhi kabhi YouTube datacenter (cloud) IP par bot-check lagata hai. Yeh free hosting ki limit hai, code ki kharabi nahi. Doosray links (direct MP4, apni videos) chalne chahiyein.
- **Badi file fail hoti hai:** Free server ki RAM 512 MB hai aur file limit 400 MB rakhi hai. 4K ya bohat badi files slow ya fail ho sakti hain. 720p/1080p behtar chalega.
- **Pehla download slow hai:** Free server so jata hai. Pehli request par takreeban 1 minute lag sakta hai, us ke baad tez ho jata hai.

## Kya fix kiya gaya tha (short mein)

- Backend kabhi deploy hi nahi hua tha — yehi asal masla tha. Ab deploy steps tayyar hain.
- Site ab asal health check se ONLINE/OFFLINE dikhati hai (pehle hamesha ONLINE dikhta tha).
- Ghalat link par ab saaf error aata hai, woh ajeeb JSON wala message nahi aayega.
- Bulk/Channel downloads ab pehle link verify karte hain, phir STARTED dikhate hain. Jhoota COMPLETED nahi aayega.
- History sirf kamyab (verify shuda) download par banti hai.
- `_worker.js` site ko backend se sab visitors ke liye jorta hai.
- Backend free hosting ke hisab se set hai: 1 worker, 2 concurrent downloads, 400 MB file limit, sahi port ($PORT).
