# Quick start: running Gift Wrap Calculator on your own computer

Gift Wrap Calculator works out how much wrapping paper your gifts need and shows you exactly where to cut. It runs on your own computer and opens in your web browser. Nothing is sent anywhere, and you don't need an account.

Setting it up takes about 15 minutes the first time. After that, starting it takes about a minute.

## What you need

- A Windows PC or a Mac.
- An internet connection for the first setup.
- A free program called **Node.js**, which runs the app in the background. Step 1 shows how to install it.

## First-time setup

### 1. Install Node.js

1. Go to [nodejs.org](https://nodejs.org).
2. Download the version marked **LTS** (the recommended one).
3. Open the downloaded file and click through the installer, keeping all the default choices.
4. Restart your computer when it finishes. This makes sure the next steps can find Node.js.

### 2. Download the app

1. Open the app's page on GitHub, using the link you were given.
2. Click the green **Code** button, then **Download ZIP**.
3. Find the ZIP file in your Downloads folder and unzip it:
   - **Windows:** right-click it and choose **Extract All**.
   - **Mac:** double-click it.
4. Move the unzipped folder somewhere easy to find, such as your **Documents** folder.

If someone sent you the ZIP file directly, skip to step 3 of this list.

### 3. Open a command window in the app's folder

You'll type two short commands. To do that, open a command window that is "in" the app's folder.

- **Windows:**
  1. Open the app's folder in File Explorer. You should see files such as `package.json` and `README.md`.
  2. Click the address bar at the top of the window, so the folder path is highlighted.
  3. Type `cmd` and press **Enter**. A black window opens.
- **Mac:**
  1. Open **Terminal** (press **Cmd + Space**, type `Terminal`, press **Enter**).
  2. Type `cd` followed by a space. Don't press Enter yet.
  3. Drag the app's folder from Finder onto the Terminal window. Its path appears after `cd`.
  4. Press **Enter**.

### 4. Install the app's parts (first time only)

Type this and press **Enter**:

```
npm install
```

Wait until it finishes and you can type again. This takes a minute or two. Yellow "warning" lines are normal and can be ignored.

## Starting the app

1. In the command window from step 3, type this and press **Enter**:

   ```
   npm run dev
   ```

2. After a few seconds you'll see a line like this:

   ```
   ➜  Local:   http://localhost:5173/
   ```

3. Open that address in your web browser. You can also hold **Ctrl** (Windows) or **Cmd** (Mac) and click it.

Leave the command window open while you use the app. Closing it stops the app.

**To stop the app:** close the command window, or click in it and press **Ctrl + C**.

**Next time:** you only need step 3 (open a command window in the folder) and then `npm run dev`. You don't need to run `npm install` again.

## Using the app

The app has three tabs: **Session**, **Gifts** and **Paper in stock**. The first time, fill them in this order:

1. **Paper in stock:** add your wrapping paper. Enter each roll's width and how much length is left. You can also add leftover sheets, give each paper an occasion (such as Christmas), and add a photo of the pattern.
2. **Gifts:** add the gifts you need to wrap. Enter each box's length, width and height, and who it's for. Two of the same thing go in as two rows.
3. **Session:** tick the gifts you want to wrap now and pick an occasion. The app suggests the paper that fits them all and leaves the least over. Below that you'll see the cutting plan and a diagram showing where to cut.

When you've made the cuts, click **I made these cuts**. The app updates how much paper you have left and removes the wrapped gifts from your list.

The gear button at the top right opens **Settings**: units (inches or centimeters), how much overlap to allow, and your list of occasions.

## Good to know

- **Your information is saved in your browser, on this computer only.** Use the same browser each time, and the same address (`http://localhost:5173`). If you clear your browser's history or site data, your gifts and paper are deleted. There's no backup, so be careful with that.
- **Barcode lookup.** On the Gifts tab you can also type the number printed under a product's barcode. The app asks UPCitemdb, a free product database, for its name and size. Sizes there are often missing, and are sometimes the item rather than its box, so measure the box when you can. It allows about 100 lookups a day.
- **LEGO set lookup is optional.** On the Gifts tab you can type a LEGO set number to fill in the box size automatically. This needs a free key from [Brickset](https://brickset.com/tools/webservices/requestkey). Paste the key into **Settings → LEGO set lookup**. Without a key, just type the sizes in yourself.
- **From Black Friday to Christmas** the app wears a Christmas theme. That's on purpose.

## If something goes wrong

- **"'npm' is not recognized" or "command not found: npm".** Node.js isn't installed yet, or the computer hasn't restarted since you installed it. Restart, then try again from step 3.
- **"Running scripts is disabled on this system" (Windows).** The command window opened as PowerShell instead of the plain one. Close it and open a new one using the `cmd` address-bar trick in step 3.
- **The address shows `5174` (or another number) instead of `5173`.** Another copy of the app is already running, probably in a command window you forgot about. Close the other one, stop this one with **Ctrl + C**, and run `npm run dev` again. Your saved information belongs to the `5173` address, so it won't show up at a different number.
- **The page is blank or stuck.** Check that the command window is still open, then refresh the page.
- **Getting a newer version.** Download the ZIP again into a new folder and repeat steps 3 and 4. Your gifts and paper stay in your browser, so nothing is lost, as long as you open the same `http://localhost:5173` address.
