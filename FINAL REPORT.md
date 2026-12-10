# FINAL REPORT

### Project summary
Soundtracker is an app for developing your own soundtracks or analyzing other people's soundtracks. You can keep track of characters, leitmotifs, tracks, and the relationships between them. 

Web app URL: [soundtracker.maxmiller.workers.dev](https://soundtracker.maxmiller.workers.dev)

### Diagrams
Database ERD
![Database ERD](./repo_assets/Soundtracker_ERD.webp)

Database Tech Stack
![Database Tech Stack](./repo_assets/Soundtracker_system_design.png)

### Demo video or GIF
Demo video

https://github.com/user-attachments/assets/18ee4995-6d10-48f1-8d79-dd1ddd5850e6

### What did you learn? (at least 3 key learnings)
- Vibe-coding an app with AI. It's very powerful. If i wanted something changed it helped to give it a specific example from somewhere else in the app, like "make this text the same size and font as the 'insert specific text here' text". Sometimes it does something wrong or adds some random detail that I need to tell it to fix. It comes with a major downside; I don't actually know the code. If I change something, I don't know if that change will have unintended consequences somewhere else. I don't really understand how anything works under the hood, just how it appears on the surface. 
- Sending automated emails. Supabase by default can only send automated emails to emaiols connected to that supabase project. In order to send auth emails to other users I had to make a new email for the app. Since I didnt ahve a domain for a buisness email, I made a seperate personal email specificly for soundtracker, make an app password for that email, and put info into supabase. 
- Hosting a website with cloudflare workers. I hosted my website from a github repo on cloudflare. A cloudflare worker is a like a bot. Mine automatically builds by web app every time I push to my github repo. Since I didn't want to pay for a domain, my app uses a default worker url. Different pages on the website don't have unique urls so you can't send a link to a specific soudntrack. This would likely be fixed by a custom domain, but like I said, that costs money. 
- Using Youtube and Spotify API. 

### Does your project integrate with AI? If yes, describe.
No. The app itself does not use any AI. 

### How did you use AI to build your project?
ChatGPT Codex did basically all the coding. I told it what to do and tested the app, making sure everything worked and looked how I wanted it to. 

### Why this project is interesting to you
I love listening to and writing soundtracks for my favorite media. Until now I've just used text documents to keep track of things, but it's hard to keep track of connections like that. So I made this app to help organize everything in a soundtrack and how it connects to everything else.  

### Explanation of failover strategy, scaling, performance, authentication, concurrency (if applicable)
It uses supabase for storage and authentication. I'm using the free tiers for everything so there's not much storage. Because of that you can't uplaod pfps or audio files. 