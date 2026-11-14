# Capturi necesare înainte de predare

Capturile nu au fost realizate automat: browser access host și Windows Computer Use
native pipe au fost indisponibile. Fișierele JSON sunt dovezi de teste, nu capturi de ecran.

Toate demonstrațiile se fac numai local, pe date demonstrative.
Nu activați codul vulnerabil în aplicația curentă.

1. **Înainte — cod:** deschideți `docs/before/auth.controller.ts.txt`,
   `notes.controller.ts.txt`, `App.jsx.txt`; capturați concatenarea SQL și HTML-ul brut.
2. **Înainte — reproducere:** rulați `npm test`; capturați testele de baseline.
   Dacă profesorul cere explicit interfața vulnerabilă, folosiți o copie separată,
   izolată, a șablonului original cu o bază demonstrativă distinctă; aceste capturi
   din cod/teste nu sunt echivalente cu capturi din UI-ul vulnerabil.
3. **După — SQL Injection:** în DevTools → Network, încercați login cu
   utilizatorul `alice' --`, parola `wrong`: 401. Apoi autentificați-vă normal cu Alice
   și căutați `' OR TRUE --`: niciun rezultat și răspuns 200.
4. **După — validare server:** pe pagina aplicației autentificate, în DevTools Console:

   ```javascript
   fetch('/api/notes?search=' + 'a'.repeat(31), {
     headers: { Authorization: 'Bearer ' + localStorage.getItem('token') }
   }).then(async r => console.log(r.status, await r.json()))
   ```

   Capturați răspunsul 400 și mesajul de maximum 30 de caractere.
   Folosiți consola deoarece input-ul interfeței limitează deja lungimea.
5. **După — XSS:** creați o notiță demonstrativă, eventual publică, cu:

   ```html
   <b onclick="alert('XSS')">Bold</b><i>Italic</i><img src=x onerror="alert('XSS')"><u>Text</u>
   ```

   Capturați afișarea Bold/Italic și DevTools → Elements: numai b/i, fără atribute
   sau img. Verificați și lista publică. Click pe Bold nu deschide alertă.
6. **După — teste:** capturați `npm test` cu 10 teste trecute și `npm run build`.

Puneți imaginile într-un director `docs/screenshots/` și inserați-le în raport.
Completați numele, grupa și linkul real al commit-ului înainte de predare.
