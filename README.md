# Emotional Light Cinema — Starter Kit v1.0
Specification-first starter kit, 2026-12-10. No installed engine, rendered video or working CLI is supplied yet. The coding agent must build and test these on your machine.

## Pornire (Windows)
1. Extrage arhiva. Deschide folderul emotional-light-cinema în terminal/IDE.
2. Verifică Node.js LTS, Git, FFmpeg/ffprobe și spațiul disponibil pentru Whisper. Agentul verifică compatibilitatea versiunilor și instrucțiunile de licențiere Remotion înainte de instalare.
3. Pornește `codex` sau `claude` dacă CLI-ul este deja instalat și autentificat. Nu sunt necesare ambele simultan.
4. Trimite: `BOOTSTRAP` (sau copiază BOOTSTRAP.md). Agentul construiește motorul, rulează testele și randează o dovadă reală. Dacă o dependență lipsește, cere doar intervenția necesară.
5. Verifică vizual proof-of-concept. După aprobare, scrie `START` pentru primul episod. Copiază exclusiv script.txt în ElevenLabs, exportă MP3-ul și salvează-l în folderul indicat. Scrie `CONTINUE`.
6. Primești MP4, thumbnail, SRT, descrieri și raport QA. Publică manual.

BOOTSTRAP este obligatoriu o singură dată. START/CONTINUE sunt mesaje către agent, nu comenzi shell existente. Agentul va implementa CLI-uri auxiliare, nu un serviciu autonom permanent. Nu porni doi agenți care modifică aceleași fișiere simultan. Poți continua în altă sesiune, pe baza fișierelor de stare.

## Principii
- 2D vectorial, Remotion + React + TypeScript; fără API video generativ, Blender sau MCP obligatoriu.
- Stilul The Light We Carry + Windowlight este aprobat și blocat; restul valorilor tehnice sunt defaults ajustabile după dovada vizuală.
- Engleză pentru audiența internațională, 20–40 secunde orientativ, 1080×1920 / 30 fps.
- Audio manual din ElevenLabs; sincronizare locală în mod implicit; aliniere ElevenLabs opțională, numai cu acord și cheie API.
- Nicio publicare automată; nicio achiziție sau încărcare externă fără acord. Verifică drepturile asupra muzicii, fonturilor și vocii.

Citește AGENTS.md pentru regulile comune, BOOTSTRAP.md pentru implementare și bible/ pentru identitate.
