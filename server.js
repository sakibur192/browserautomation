const express = require("express");

const {
    startBrowser,
     restartBrowser,
    saveSession,
    getPage,
     getContext,
     getBusyStatus,
    getPageSafe,
    isShowingLoginForm,
    getStats
} = require("./browser");

const { startWatchdog } = require("./watchdog");
const config = require("./config");


const app = express();

app.use(express.json());

let meState = "LOGIN";
let otpAttempts = 0;
const MAX_OTP_ATTEMPTS = 3;

const queue = [];
let processing = false;

async function processQueue() {

    if (processing) {
        return;
    }

    processing = true;

    while (queue.length > 0) {

        const job = queue.shift();

        try {

            const result = await job.task();

            job.resolve(result);

        } catch (err) {

            // Best-effort: if this failure looks like the session died
            // mid-task (timeout waiting for a post-login element, page
            // closed), correct meState immediately instead of waiting
            // for the next watchdog poll — keeps /me/status accurate
            // for the Android app's next background check.
            const msg = (err && err.message) || "";
            const looksLikeSessionDeath =
                /waiting for (selector|locator)/i.test(msg) ||
                /Timeout .* exceeded/i.test(msg) ||
                /Target (page|context|browser) closed/i.test(msg);

            if (looksLikeSessionDeath) {
                isShowingLoginForm()
                    .then(showingLogin => {
                        if (showingLogin) meState = "LOGIN";
                    })
                    .catch(() => {});
            }

            job.reject(err);

        }

    }

    processing = false;
}

function addToQueue(task) {

    return new Promise((resolve, reject) => {

        queue.push({
            task,
            resolve,
            reject
        });

        processQueue();

    });

}








const { Client } = require('pg');

// Hardcoded database configurations as requested
const client = new Client({
  user: 'sakib_user',
  host: 'localhost', // Since the DB is on the same VPS
  database: 'sakib_db',
  password: 'sakib_user',
  port: 5432,
});

async function connectDB() {
  try {
    await client.connect();
    console.log('Successfully connected to PostgreSQL database!');
    
    // Quick test query to verify everything works
    const res = await client.query('SELECT NOW()');
    console.log('Database time:', res.rows[0].now);
    
  } catch (err) {
    console.error('Connection error', err.stack);
  }
}

connectDB();










app.post("/me/restart", async (req, res) => {

    try {

        const page = await getPageSafe();

        await page.goto(
            "https://businessweb-mobi.com/",
            {
                waitUntil: "domcontentloaded"
            }
        );

        meState = "LOGIN";
        otpAttempts = 0;

        res.redirect("/me");

    } catch (err) {

        res.send(err.message);

    }

});

app.post("/me/reset", async (req, res) => {

    const page = await getPageSafe();

    meState = "LOGIN";
    otpAttempts = 0;

    await page.goto(
        "https://businessweb-mobi.com/auth/login",
        {
            waitUntil: "networkidle"
        }
    );

    res.redirect("/me");
});


app.get("/me", async (req, res) => {

    const page = await getPageSafe();

    const screenshot = await page.screenshot({
        type: "png",
        fullPage: true
    });

    const image = screenshot.toString("base64");

    let form = "";

    if (meState === "LOGIN") {

        form = `

            <h3>Login</h3>

            <form method="POST" action="/me">

                <input
                    name="username"
                    placeholder="Username"
                    required
                >

                <br><br>

                <input
                    name="password"
                    type="password"
                    placeholder="Password"
                    required
                >

                <br><br>

                <button type="submit">
                    Login
                </button>

            </form>

        `;

    }
    else if (meState === "OTP") {

        form = `

            <h3>
                OTP Verification
                (${otpAttempts}/${MAX_OTP_ATTEMPTS})
            </h3>

            <form method="POST" action="/me">

                <input
                    name="otp"
                    placeholder="2FA Code"
                    required
                >

                <br><br>

                <button type="submit">
                    Verify
                </button>

            </form>

        `;

    }
else {

    form = `
        <h2 style="color:green">
            Logged In Successfully
        </h2>

        <br>

        <form
            method="POST"
            action="/me/logout"
        >

            <button
                type="submit"
                style="
                    background:red;
                    color:white;
                    padding:10px 20px;
                    border:none;
                    cursor:pointer;
                "
            >
                Logout
            </button>

        </form>

        <br>

        <form
            method="POST"
            action="/me/reset"
        >

            <button
                type="submit"
            >
                Start Over
            </button>

        </form>
    `;

}

    res.send(`

        <html>

        <body>

            <h2>Browser Screen</h2>

            <img
                src="data:image/png;base64,${image}"
                style="width:100%;max-width:1200px"
            >

            <hr>

            ${form}

            <hr>

            <form method="POST" action="/me/reset">

                <button
                    type="submit"
                    style="
                        background:red;
                        color:white;
                        padding:10px;
                    "
                >
                    Start From Beginning
                </button>

            </form>

        </body>

        </html>

    `);

});

app.post(
    "/me",
    express.urlencoded({
        extended: true
    }),
    async (req, res) => {

        try {

            const page = await getPageSafe();

            //------------------------------------
            // LOGIN STAGE
            //------------------------------------

            if (meState === "LOGIN") {

                const {
                    username,
                    password
                } = req.body;

                if (!username || !password) {
                    return res.redirect("/me");
                }

                //------------------------------------
                // Username
                //------------------------------------

                const usernameInput =
                    page.locator("#log");

                await usernameInput.waitFor({
                    state: "visible",
                    timeout: 30000
                });

                await usernameInput.click();
                await usernameInput.press("Control+A");
                await usernameInput.press("Backspace");
                await usernameInput.fill(username);

                //------------------------------------
                // Password
                //------------------------------------

                const passwordInput =
                    page.locator("#pass");

                await passwordInput.waitFor({
                    state: "visible",
                    timeout: 30000
                });

                await passwordInput.click();
                await passwordInput.press("Control+A");
                await passwordInput.press("Backspace");
                await passwordInput.fill(password);

                //------------------------------------
                // Remember Me
                //------------------------------------

                const remember =
                    page.locator(
                        'input[name="rememberMe"]'
                    );

                if (!(await remember.isChecked())) {

                    await remember.check();

                }

                //------------------------------------
                // Login Button
                //------------------------------------

                const loginButton =
                    page.locator(
                        'button[data-testid="submit-button"]'
                    ).first();

                await loginButton.waitFor({
                    state: "visible"
                });

                await loginButton.click();

                //------------------------------------
                // Wait OTP Page
                //------------------------------------

                await page.locator("#mfaCode")
                    .waitFor({
                        state: "visible",
                        timeout: 30000
                    });

                meState = "OTP";
                otpAttempts = 0;

                return res.redirect("/me");
            }

            //------------------------------------
            // OTP STAGE
            //------------------------------------

            if (meState === "OTP") {

                const { otp } = req.body;

                if (!otp) {
                    return res.redirect("/me");
                }

                otpAttempts++;

                //------------------------------------
                // OTP Input
                //------------------------------------

                const otpInput =
                    page.locator("#mfaCode");

                await otpInput.waitFor({
                    state: "visible",
                    timeout: 30000
                });

                await otpInput.click();
                await otpInput.press("Control+A");
                await otpInput.press("Backspace");
                await otpInput.fill(otp);

                //------------------------------------
                // Final Login Button
                //------------------------------------

                const finalLoginButton =
                    page.locator(
                        'button[data-testid="submit-button"]'
                    ).last();

                await finalLoginButton.waitFor({
                    state: "visible"
                });

                await finalLoginButton.click();

                //------------------------------------
                // Wait
                //------------------------------------

                await page.waitForTimeout(5000);

                //------------------------------------
                // Check if OTP page still exists
                //------------------------------------

                const otpCount =
                    await page
                        .locator("#mfaCode")
                        .count();

                if (otpCount > 0) {

                    const visible =
                        await page
                            .locator("#mfaCode")
                            .isVisible()
                            .catch(() => false);

                    if (visible) {

                        if (
                            otpAttempts >=
                            MAX_OTP_ATTEMPTS
                        ) {

                            meState = "LOGIN";
                            otpAttempts = 0;

                        }

                        return res.redirect("/me");
                    }
                }

                //------------------------------------
                // Login Success
                //------------------------------------

                meState = "DONE";
                otpAttempts = 0;

                await saveSession();

                return res.redirect("/me");
            }

            //------------------------------------
            // DONE
            //------------------------------------

            return res.redirect("/me");

        } catch (err) {

            const page = await getPageSafe();

            const screenshot =
                await page.screenshot({
                    type: "png",
                    fullPage: true
                });

            const image =
                screenshot.toString("base64");

            res.send(`
                <html>
                <body>

                    <h2 style="color:red">
                        ERROR
                    </h2>

                    <pre>
${err.stack}
                    </pre>

                    <img
                        src="data:image/png;base64,${image}"
                        style="width:100%"
                    >

                    <br><br>

                    <a href="/me">
                        Back
                    </a>

                </body>
                </html>
            `);
        }
    }
);



// app.post("/me/logout", async (req, res) => {

//     try {

//         const page = await getPageSafe();

//         const logoutButton =
//             page.locator(
//                 "button.nav-item--logout"
//             );

//         await logoutButton.waitFor({
//             state: "visible",
//             timeout: 10000
//         });

//         await logoutButton.click();

//         //------------------------------------
//         // Reset local state
//         //------------------------------------

//         meState = "LOGIN";
//         otpAttempts = 0;

//         //------------------------------------
//         // Wait a little
//         //------------------------------------

//         await page.waitForTimeout(3000);

//         return res.redirect("/me");

//     } catch (err) {

//         console.error(err);

//         return res.redirect("/me");

//     }

// });
app.post("/me/logout", async (req, res) => {
    try {
        const page = await getPageSafe();

        // 1. Click the initial navigation logout button
        const logoutButton = page.locator("button.nav-item--logout");
        await logoutButton.waitFor({
            state: "visible",
            timeout: 10000
        });
        await logoutButton.click();

        // 2. Click the confirmation modal button
        // We use the exact class from your HTML snippet
        const confirmButton = page.locator("button.logout-modal__confirm--danger");
        await confirmButton.waitFor({
            state: "visible",
            timeout: 5000 // A short timeout since modals usually appear instantly
        });
        await confirmButton.click();

        //------------------------------------
        // Reset local state
        //------------------------------------
        meState = "LOGIN";
        otpAttempts = 0;

        //------------------------------------
        // Wait a little for the session to clear
        //------------------------------------
        await page.waitForTimeout(3000);
        return res.redirect("/me");

    } catch (err) {
        console.error("Logout process encountered an error:", err);
        return res.redirect("/me");
    }
});
app.get("/", (req, res) => {
    res.send("Automation Running");
});



app.get("/history", async (req, res) => {

    try {

        const result = await client.query(`
            SELECT *
            FROM transactions
            ORDER BY id DESC
            LIMIT 500
        `);

        res.json({
            success: true,
            total: result.rows.length,
            data: result.rows
        });

    } catch (err) {

        res.status(500).json({
            success: false,
            error: err.message
        });

    }

});




app.get("/history-failed", async (req, res) => {

    try {

        const result = await client.query(`
            SELECT *
            FROM transactions
            WHERE status = 'FAILED'
            ORDER BY id DESC
        `);

        res.json({
            success: true,
            total: result.rows.length,
            data: result.rows
        });

    } catch (err) {

        res.status(500).json({
            success: false,
            error: err.message
        });

    }

});



app.get("/history/:id", async (req, res) => {

    try {

        const result = await client.query(`
            SELECT *
            FROM transactions
            WHERE id = $1
        `,
        [
            req.params.id
        ]);

        if (result.rows.length === 0) {

            return res.status(404).json({
                success: false,
                error: "Transaction not found"
            });

        }

        res.json({
            success: true,
            data: result.rows[0]
        });

    } catch (err) {

        res.status(500).json({
            success: false,
            error: err.message
        });

    }

});




app.get("/history-success", async (req, res) => {

    try {

        const result = await client.query(`
            SELECT *
            FROM transactions
            WHERE status = 'SUCCESS'
            ORDER BY id DESC
        `);

        res.json({
            success: true,
            total: result.rows.length,
            data: result.rows
        });

    } catch (err) {

        res.status(500).json({
            success: false,
            error: err.message
        });

    }

});





app.get("/switches", async (req, res) => {

    try {

        const result = await client.query(`
            SELECT *
            FROM automation_settings
            WHERE id = 1
        `);

        res.json({
            success: true,
            data: result.rows[0]
        });

    } catch (err) {

        res.status(500).json({
            success: false,
            error: err.message
        });

    }

});




app.post("/main-switch/on", async (req, res) => {

    try {

        await client.query(`
            UPDATE automation_settings
            SET
                main_switch = 10,
                updated_at = NOW()
            WHERE id = 1
        `);

        res.json({
            success: true,
            main_switch: 10
        });

    } catch (err) {

        res.status(500).json({
            success: false,
            error: err.message
        });

    }

});



app.post("/main-switch/off", async (req, res) => {

    try {

        await client.query(`
            UPDATE automation_settings
            SET
                main_switch = 0,
                updated_at = NOW()
            WHERE id = 1
        `);

        res.json({
            success: true,
            main_switch: 0
        });

    } catch (err) {

        res.status(500).json({
            success: false,
            error: err.message
        });

    }

});


app.post("/sub-switch/on", async (req, res) => {

    try {

        await client.query(`
            UPDATE automation_settings
            SET
                sub_switch = 20,
                updated_at = NOW()
            WHERE id = 1
        `);

        res.json({
            success: true,
            sub_switch: 20
        });

    } catch (err) {

        res.status(500).json({
            success: false,
            error: err.message
        });

    }

});
app.post("/sub-switch/off", async (req, res) => {

    try {

        await client.query(`
            UPDATE automation_settings
            SET
                sub_switch = 0,
                updated_at = NOW()
            WHERE id = 1
        `);

        res.json({
            success: true,
            sub_switch: 0
        });

    } catch (err) {

        res.status(500).json({
            success: false,
            error: err.message
        });

    }

});


app.get("/setup-database", async (req, res) => {

    try {

        //------------------------------------------------------
        // automation_settings
        //------------------------------------------------------

        await client.query(`

            CREATE TABLE IF NOT EXISTS automation_settings (

                id SERIAL PRIMARY KEY,

                main_switch INTEGER NOT NULL DEFAULT 10,

                sub_switch INTEGER NOT NULL DEFAULT 20,

                updated_at TIMESTAMP NOT NULL DEFAULT NOW()

            )

        `);

        //------------------------------------------------------
        // transactions
        //------------------------------------------------------

        await client.query(`

            CREATE TABLE IF NOT EXISTS transactions (

                id BIGSERIAL PRIMARY KEY,

                type VARCHAR(20) NOT NULL,

                reference_id VARCHAR(100),

                web_user_id BIGINT,

                withdraw_code VARCHAR(100),

                amount NUMERIC(18,2),

                status VARCHAR(20) NOT NULL DEFAULT 'PENDING',

                failure_reason TEXT,

                request_json JSONB,

                response_json JSONB,

                duration_ms INTEGER,

                created_at TIMESTAMP NOT NULL DEFAULT NOW(),

                completed_at TIMESTAMP

            )

        `);

        //------------------------------------------------------
        // Insert default settings if table is empty
        //------------------------------------------------------

        const result = await client.query(
            "SELECT COUNT(*) FROM automation_settings"
        );

        if (Number(result.rows[0].count) === 0) {

            await client.query(`

                INSERT INTO automation_settings
                (
                    main_switch,
                    sub_switch
                )
                VALUES
                (
                    10,
                    20
                )

            `);

        }

        res.json({
            success: true,
            message: "Database setup completed."
        });

    } catch (err) {

        console.error(err);

        res.status(500).json({
            success: false,
            error: err.message
        });

    }

});











// async function deposit(webUserId, amount) {

//                 const page = await getPageSafe();

//                 console.log("\n==============================");
//                 console.log("START DEPOSIT");
//                 console.log("User:", webUserId);
//                 console.log("Amount:", amount);
//                 console.log("==============================");

//                 try {

//                     //----------------------------------------------------
//                     // Open Deposit Modal
//                     //----------------------------------------------------

// await page.reload();
//     await page.waitForLoadState("domcontentloaded");

//                     console.log("[1] Clicking Deposit button...");

//                     await page.getByTestId("deposit-show-button").click();

//                     //----------------------------------------------------
//                     // Wait for User ID Input
//                     //----------------------------------------------------

//                     console.log("[2] Waiting for User ID input...");

//                     const userInput = page
//                         .locator('div[data-testid="deposit-search-user-input"]')
//                         .locator("input#client_id");

//                     await userInput.waitFor({
//                         state: "visible",
//                         timeout: 30000
//                     });

//                     console.log("[3] Filling User ID...");

//                     await userInput.click();

//                     await userInput.press("Control+A");
//                     await userInput.press("Backspace");

//                     await userInput.fill(String(webUserId));

//                     const typedId = await userInput.inputValue();

//                     console.log("Typed User ID =", typedId);

//                     if (typedId !== String(webUserId)) {
//                         throw new Error(
//                             `User ID mismatch. Expected ${webUserId}, Got ${typedId}`
//                         );
//                     }

//                     //----------------------------------------------------
//                     // Click Next
//                     //----------------------------------------------------

//                     console.log("[4] Clicking Next...");

//                     const nextButton = page.getByTestId("deposit-search-user-submit");

//                     await nextButton.waitFor({
//                         state: "visible"
//                     });

//                     await Promise.all([
//                         nextButton.click(),
//                         page.waitForLoadState("networkidle").catch(() => {})
//                     ]);

//                     console.log("[5] Waiting for Amount input...");

//                     //----------------------------------------------------
//                     // Wait Amount Input
//                     //----------------------------------------------------

//                     const amountInput = page.locator("input#amount");

//                     await amountInput.waitFor({
//                         state: "visible",
//                         timeout: 30000
//                     });

//                     console.log("[6] Filling Amount...");

//                     await amountInput.click();

//                     await amountInput.press("Control+A");
//                     await amountInput.press("Backspace");

//                     await amountInput.fill(String(amount));

//                     const typedAmount = await amountInput.inputValue();

//                     console.log("Typed Amount =", typedAmount);

//                     //----------------------------------------------------
//                     // Deposit Button
//                     //----------------------------------------------------

//                     console.log("[7] Waiting Deposit button...");

//             const depositModal = page.getByTestId("modal-deposit-amount");

//             await depositModal.waitFor({
//                 state: "visible"
//             });

//             const depositButton = depositModal.getByRole("button", {
//                 name: "Deposit"
//             });

//             await depositButton.click();





//                     try {
//             const errorToastSelector = 'h4.custom-toast__title[data-v-38b0b119]';

//             // We race the error toast against the modal disappearing. 
//             // If the modal hides, it usually means the form successfully processed!
//             await Promise.race([
//                 page.waitForSelector(errorToastSelector, { state: 'attached', timeout: 4000 }),
//                 depositModal.waitFor({ state: 'hidden', timeout: 4000 })
//             ]);

//             // Check if the error element actually exists right now
//             const hasError = await page.locator(errorToastSelector).count();

//             if (hasError > 0) {
//                 console.log("========== FAILED (Toast Error Detected) ==========");
//                 return {
//                     success: false,
//                     reason: "Error toast appeared on page."
//                 };
//             }

//             console.log("Modal closed or processed without visible errors.");

//         } catch (raceError) {
//             // Fallback catch if timeouts happen, but no visible error banner exists
//             console.log("Outcome resolution trace:", raceError.message);
//         }







//                     console.log("========== SUCCESS ==========");

//                     return {
//                         success: true
//                     };

//                 } catch (err) {

//                     console.log("========== FAILED ==========");
//                     console.log(err);

//                     try {

//                         // await page.screenshot({
//                         //     path: `deposit-error-${Date.now()}.png`,
//                         //     fullPage: true
//                         // });

//                         console.log("Screenshot saved.");

//                     } catch {}

//                     throw err;
//                 }

// }

// async function deposit(webUserId, amount) {

//     const page = await getPageSafe();

//     console.log("\n==============================");
//     console.log("START DEPOSIT");
//     console.log("User:", webUserId);
//     console.log("Amount:", amount);
//     console.log("==============================");

//     try {

//         //----------------------------------------------------
//         // Open Deposit Modal
//         //----------------------------------------------------

//         await page.reload();
//         await page.waitForLoadState("domcontentloaded");

//         console.log("[1] Clicking Deposit button...");

//         await page.getByTestId("deposit-show-button").click();

//         //----------------------------------------------------
//         // Wait for User ID Input
//         //----------------------------------------------------

//         console.log("[2] Waiting for User ID input...");

//         const userInput = page
//             .locator('div[data-testid="deposit-search-user-input"]')
//             .locator("input#client_id");

//         await userInput.waitFor({
//             state: "visible",
//             timeout: 30000
//         });

//         console.log("[3] Filling User ID...");

//         await userInput.click();

//         await userInput.press("Control+A");
//         await userInput.press("Backspace");

//         await userInput.fill(String(webUserId));

//         const typedId = await userInput.inputValue();

//         console.log("Typed User ID =", typedId);

//         if (typedId !== String(webUserId)) {
//             throw new Error(
//                 `User ID mismatch. Expected ${webUserId}, Got ${typedId}`
//             );
//         }

//         //----------------------------------------------------
//         // Click Next
//         //----------------------------------------------------

//         console.log("[4] Clicking Next...");

//         const nextButton = page.getByTestId("deposit-search-user-submit");

//         await nextButton.waitFor({
//             state: "visible"
//         });

//         await Promise.all([
//             nextButton.click(),
//             page.waitForLoadState("networkidle").catch(() => {})
//         ]);

//         console.log("[5] Waiting for Amount input...");

//         //----------------------------------------------------
//         // Wait Amount Input
//         //----------------------------------------------------

//         // const amountInput = page.locator("input#amount");
//  const amountInput = page.locator('input[data-testid="deposit-amount-input"]');

//         await amountInput.waitFor({
//             state: "visible",
//             timeout: 30000
//         });

//         console.log("[6] Filling Amount...");

//         await amountInput.click();

//         await amountInput.press("Control+A");
//         await amountInput.press("Backspace");

//         await amountInput.fill(String(amount));

//         const typedAmount = await amountInput.inputValue();

//         console.log("Typed Amount =", typedAmount);

//         //----------------------------------------------------
//         // Deposit Button
//         //----------------------------------------------------

//         console.log("[7] Waiting Deposit button...");

//         const depositModal = page.getByTestId("modal-deposit-amount");

//         await depositModal.waitFor({
//             state: "visible"
//         });

//         const depositButton = depositModal.getByRole("button", {
//             name: "Deposit"
//         });

//         await depositButton.click();

//         //----------------------------------------------------
//         // Look for Error Toast vs. Success Path
//         //----------------------------------------------------
//         console.log("[8] Checking transaction outcome...");

//         // Give the network and UI animations a clear moment to settle down
//         await page.waitForTimeout(2000);

//         // Explicitly check if a visible error message toast is on screen right now
//         const errorToastSelector = 'h4.custom-toast__title[data-v-38b0b119]';
//         const activeErrorToast = page.locator(errorToastSelector).filter({ hasText: 'Error' });
//         const isErrorVisible = await activeErrorToast.isVisible().catch(() => false);

//         if (isErrorVisible) {
//             console.log("========== FAILED (Toast Error Confirmed) ==========");
//             return {
//                 success: false,
//                 reason: "Error toast appeared on page."
//             };
//         }

//         console.log("No active error toast visible. Verification clear.");
//         console.log("========== SUCCESS ==========");

//         return {
//             success: true
//         };

//     } catch (err) {

//         console.log("========== FAILED ==========");
//         console.log(err);

//         try {
//             // await page.screenshot({
//             //     path: `deposit-error-${Date.now()}.png`,
//             //     fullPage: true
//             // });
//             console.log("Screenshot saved.");
//         } catch {}

//         throw err;
//     }
// }


//======================================================================
// HYBRID DEPOSIT: button click er bodole shorashori 2 ta request
//======================================================================

//----------------------------------------------------------------------
// STEP LOG: kothay thamlo ar keno thamlo, ta console e dekhar jonno
// Token, cookie ba login header kokhono log hoy na.
//----------------------------------------------------------------------
let traceSeq = 0;

function whyStopped(msg, step) {
    if (/Mark transaction/.test(step)) return "MONEY ALREADY MOVED, only saving to the database failed. DO NOT RETRY, even if history says FAILED.";
    if (/^(Unauthorized|Missing field|Switch is OFF)/.test(msg)) return "Request was rejected at the start. Nothing was sent to the site.";
    if (/^NOT_SENT.*(history check|MISMATCH)/.test(msg)) return "Blocked because of an EARLIER transaction with an unclear result. This one was not sent. Check the earlier one on the site before retrying.";
    if (/^NOT_SENT/.test(msg)) return "Money request was NOT completed. No money moved. Fix the reason above, then retry.";
    if (/^REFUSED/.test(msg)) return "The site answered NO. The reason above is the site's own message.";
    if (/^UNKNOWN/.test(msg)) return "Money request was sent but there is no clear answer. DO NOT RETRY, check the site history first.";
    if (/^MISMATCH/.test(msg)) return "Site said success but the details differ. DO NOT RETRY, check this operation on the site.";
    return "Unexpected error (code, browser or database). See the step above and the error stack below.";
}

function newTrace(kind) {
    const id = kind + "#" + (++traceSeq);
    const t0 = Date.now();
    let n = 0, last = "start", held = "", stopped = false;
    const out = (mark, text) => console.log(
        new Date().toISOString().slice(11, 23) + " [" + id + " +" + (Date.now() - t0) + "ms] " + mark + " " + text
    );
    return {
        // step = ekhon ja shuru hocche. Eirpor kichu na ashle ekhanei atkeche.
        step(text) { last = (++n) + ". " + text; out("-->", last); },
        // hold = porer check step holeo asol thamar jayga eta-i dekhabe
        hold() { held = last; },
        ok(text) { out("  OK", text); },
        info(text) { out("  ..", text); },
        stop(err) {
            if (stopped) return;
            stopped = true;
            const msg = String((err && err.message) || err).split("\n")[0];
            out("XXX", "STOPPED AT : " + (held || last));
            out("XXX", "REASON     : " + msg);
            out("XXX", "MEANING    : " + whyStopped(msg, held || last));
        },
        done(text) { out("===", "FINISHED: " + text); }
    };
}

// Queue te ek shomoy ekta-i kaj cole, tai cholti kaj er trace ekhane thake
let T = newTrace("BOOT");

const HYBRID_SITE =  "https://businessweb-mobi.com";
const HYBRID_API = HYBRID_SITE + "/main-api/";
const HYBRID_REF_ID = 216;
const HYBRID_DEPOSIT_TIMEOUT = 45000; // deposit er uttor er jonno opekkha
const hybridHeaders = new WeakMap(); // page -> site er nijer login header

function hybridWatch(page) {
    if (hybridHeaders.has(page)) return;
    hybridHeaders.set(page, null);
    const skip = ["host", "connection", "content-length", "accept-encoding", "cookie"];
    page.on("request", r => {
        if (!r.url().startsWith(HYBRID_API)) return;
        // Amader nijer pathano request theke header neya jabe na
        if (/WebMobileCash\/(User\/Get|Deposit\/(Add|Payout|FindPayoutByCode))/.test(r.url())) return;
        const next = Object.fromEntries(
            Object.entries(r.headers()).filter(([k]) => !skip.includes(k) && !k.startsWith(":"))
        );
        // Login chara request jeno login shoho header ta muche na dey
        const old = hybridHeaders.get(page);
        if (old && old.authorization && !next.authorization) return;
        if (next.authorization && !(old && old.authorization)) console.log("[hybrid] login header captured from site");
        hybridHeaders.set(page, next);
    });
}

// Browser khullei header dhora shuru, jate prothom deposit e reload na lage
setInterval(() => {
    try { const p = getPage(); if (p && !p.isClosed()) hybridWatch(p); } catch {}
}, 1000);

const hybridSleep = ms => new Promise(r => setTimeout(r, ms));
const isAuthFail = r => r.code === 401 || r.code === 403;

// Page ekbar reload kore notun login header neya
async function hybridRefresh(page) {
    T.step("Reload page to get a fresh login header");
    hybridHeaders.set(page, null);
    await page.reload({ waitUntil: "domcontentloaded", timeout: 30000 });
    T.ok("page reloaded, waiting up to 10s for the site to send its header");
    for (let i = 0; i < 50 && !hybridHeaders.get(page); i++) {
        await new Promise(r => setTimeout(r, 200));
    }
    if (!hybridHeaders.get(page)) throw new Error("NOT_SENT: site er login header pawa jay ni");
    T.ok("header captured, has authorization = " + !!hybridHeaders.get(page).authorization);
}

// Request pathanor dhoron: "chrome" = khola site er bhitor theke (site nije jemon pathay)
//                         "node"   = Node theke, "fresh" = Node theke protibar notun connection
const HYBRID_MODE = "chrome";

// Site khub druto pora por request nile mana kore ba atke dey, tai majhe birati
const HYBRID_GAP = 3000;
let hybridLastAt = 0;

async function hybridSend(page, method, url, data, timeout, mode = HYBRID_MODE, gap = HYBRID_GAP) {
    const wait = hybridLastAt + gap - Date.now();
    if (wait > 0) {
        T.info("waiting " + wait + "ms gap before next request");
        await hybridSleep(wait);
    }
    const name = method + " " + url.replace(HYBRID_API + "api/WebMobileCash/", "");
    const t = Date.now();
    T.info("request SENDING " + name + " (mode " + mode + ", max " + timeout + "ms)");
    try {
        const res = await hybridSendNow(page, method, url, data, timeout, mode);
        const j = res.json;
        T.info("request ANSWER  " + name + " -> HTTP " + res.code + " in " + (Date.now() - t) + "ms, " + (j
            ? "Success=" + j.Success + " MessageId=" + j.MessageId + " Message=" + j.Message
            : "NOT JSON: " + JSON.stringify(res.preview)));
        return res;
    } catch (err) {
        T.info("request FAILED  " + name + " after " + (Date.now() - t) + "ms: " + err.message.split("\n")[0]);
        throw err;
    } finally {
        hybridLastAt = Date.now();
    }
}

async function hybridSendNow(page, method, url, data, timeout, mode) {
    const headers = { ...hybridHeaders.get(page) };
    delete headers["content-type"];
    if (data) headers["content-type"] = "application/json";
    let code, text;

    if (mode === "chrome") {
        // Ei header gulo Chrome nijei boshay
        for (const k of Object.keys(headers)) {
            if (/^(sec-|origin$|referer$|user-agent$|accept-language$)/.test(k)) delete headers[k];
        }
        const job = page.evaluate(async ({ method, url, headers, body, timeout }) => {
            const ctl = new AbortController();
            const t = setTimeout(() => ctl.abort(), timeout);
            try {
                const res = await fetch(url, {
                    method, headers, body, credentials: "include", redirect: "manual", signal: ctl.signal
                });
                return { code: res.status, text: await res.text() };
            } catch (e) {
                return { error: ctl.signal.aborted ? "Timeout " + timeout + "ms exceeded." : String(e.message || e) };
            } finally { clearTimeout(t); }
        }, { method, url, headers, body: data ? JSON.stringify(data) : undefined, timeout });
        job.catch(() => {});
        let guard;
        const out = await Promise.race([job, new Promise((_, no) => {
            guard = setTimeout(() => no(new Error("Timeout: Chrome uttor dicche na")), timeout + 5000);
        })]).finally(() => clearTimeout(guard));
        if (out.error) throw new Error("chrome: " + out.error);
        ({ code, text } = out);
    } else {
        if (mode === "fresh") headers.connection = "close";
        const res = await page.context().request.fetch(url, {
            method, headers, data, timeout, maxRedirects: 0, maxRetries: 0
        });
        code = res.status();
        text = await res.text();
    }

    let json = null;
    try { json = JSON.parse(text); } catch {}
    return { code, json, preview: json ? "" : String(text).slice(0, 200) };
}

function hybridPost(page, path, data, timeout, mode, gap) {
    return hybridSend(page, "POST", HYBRID_API + "api/WebMobileCash/" + path, data, timeout, mode, gap);
}

// Customer khoja + notun token ana. Ete taka jay na.
async function hybridGetUser(webUserId) {
    T.step("Check User ID format");
    if (!/^\d+$/.test(String(webUserId))) throw new Error("NOT_SENT: User ID thik na");
    T.ok("User ID format is valid");

    T.step("Get browser page (user lookup)");
    const page = await getPageSafe();
    T.ok("page ready, url = " + page.url().split("?")[0]);
    hybridWatch(page);
    let reloaded = false;
    T.info("login header in memory = " + !!hybridHeaders.get(page));
    if (!hybridHeaders.get(page)) { await hybridRefresh(page); reloaded = true; }

    // Ei dhape taka jay na, tai network e atkale nirapode abar try kora jay
    const ask = async () => {
        for (let i = 1; ; i++) {
            try {
                return await hybridPost(page, "User/Get",
                    { userId: Number(webUserId), refId: HYBRID_REF_ID }, 8000);
            } catch (err) {
                const m = err.message.split("\n")[0];
                T.info("User/Get try " + i + " of 3 failed: " + m);
                if (i >= 3) throw new Error("NOT_SENT: site uttor dey ni - " + m);
            }
        }
    };
    // Reload er por site er login token ashte ektu shomoy lage, tai opekkha kore abar try
    const askUntilLogin = async tries => {
        let x = await ask();
        for (let i = 0; i < tries && isAuthFail(x); i++) { T.info("HTTP " + x.code + " = not logged in yet, retry " + (i + 1) + " of " + tries); await hybridSleep(1000); x = await ask(); }
        return x;
    };

    T.step("Find customer " + webUserId + " on site (User/Get)");
    let r = await askUntilLogin(reloaded ? 8 : 2);
    if (isAuthFail(r) && !reloaded) { T.info("still HTTP " + r.code + ", reloading page once"); await hybridRefresh(page); T.step("Find customer again after reload (User/Get)"); r = await askUntilLogin(8); }
    if (isAuthFail(r)) {
        const formShown = await isShowingLoginForm().catch(() => false);
        T.info("login form is showing = " + formShown);
        if (formShown) meState = "LOGIN";
        throw new Error("NOT_SENT: login shesh, abar login korun (HTTP " + r.code + ")");
    }
    // Site "na" bolle ekbar theme abar try, karon druto request eo site "na" bole
    if (r.code === 200 && (!r.json || r.json.Success !== true)) {
        T.info("site said no to User/Get, waiting 2s and asking one more time");
        await hybridSleep(2000);
        r = await ask();
    }
    T.step("Check customer details from site");
    const u = r.json && r.json.User;
    if (!r.json || r.json.Success !== true || !u || !u.Token) {
        throw new Error("NOT_SENT: user pawa jay ni - " + ((r.json && r.json.Message) || "HTTP " + r.code));
    }
    if (String(u.Id) !== String(webUserId)) throw new Error("NOT_SENT: site onno user diyeche");
    T.ok("customer found: id = " + u.Id + ", userToken received = yes");
    return { page, id: u.Id, name: u.Name, token: u.Token };
}

async function deposit(webUserId, amount) {
    T.step("Check amount");
    const sum = Number(amount);
    if (!Number.isFinite(sum) || sum <= 0) throw new Error("NOT_SENT: amount thik na");
    T.ok("amount = " + sum);

    // Ager kono deposit er fol ojana thakle abar pathabe na (double deposit bondho)
    T.step("Safety check: old UNKNOWN / MISMATCH / PENDING deposits in last 24h");
    const risk = await client.query(`
        SELECT
          COUNT(*) FILTER (WHERE failure_reason LIKE 'MISMATCH%')::int AS mismatch,
          COUNT(*) FILTER (WHERE web_user_id = $1 AND amount = $2 AND failure_reason LIKE 'UNKNOWN%')::int AS unknown,
          COUNT(*) FILTER (WHERE web_user_id = $1 AND amount = $2 AND status = 'PENDING')::int AS pending
        FROM transactions
        WHERE type = 'deposit' AND created_at > NOW() - INTERVAL '24 hours'
    `, [webUserId, sum]);
    const k = risk.rows[0];
    T.info("mismatch = " + k.mismatch + ", unknown = " + k.unknown + ", pending = " + k.pending + " (1 pending is this deposit itself)");
    if (k.mismatch > 0) throw new Error("NOT_SENT: age MISMATCH deposit ta check korun");
    // pending 1 ta = ei deposit nijei. Beshi hole ager ta majhpothe theme geche.
    if (k.unknown > 0 || k.pending > 1) {
        throw new Error("NOT_SENT: ei user er ager same amount er fol ojana, history check korun");
    }

    T.ok("safe to continue");

    const user = await hybridGetUser(webUserId);
    const t1 = Date.now();

    T.step("SEND MONEY: Deposit/Add, user " + webUserId + ", amount " + sum);
    let r;
    try {
        r = await hybridPost(user.page, "Deposit/Add", { amount: sum, userToken: user.token }, HYBRID_DEPOSIT_TIMEOUT);
    } catch (err) {
        // Connection-i hoyni, mane request site porjonto jay ni
        if (/ECONNREFUSED|ENOTFOUND|EAI_AGAIN/.test(err.message)) {
            throw new Error("NOT_SENT: site e connect hoyni");
        }
        T.info("no answer after sending, result is UNKNOWN");
        return { success: false, reason: "UNKNOWN: " + err.message.split("\n")[0] };
    }

    T.step("Read the site's deposit answer");
    const d = r.json, op = d && d.Operation;
    if (r.code === 401) throw new Error("NOT_SENT: login shesh (HTTP 401)");
    if (d && d.Success === true) {
        const same = op && String(op.UserId) === String(webUserId) && Number(d.Summa) === sum;
        const operationId = op && op.OperationId;
        T.info("operation " + operationId + ": site user = " + (op && op.UserId) + ", site amount = " + d.Summa + " | expected user = " + webUserId + ", amount = " + sum);
        if (!same) {
            return { success: false, reason: "MISMATCH: operation " + operationId, operationId };
        }
        T.ok("deposit confirmed by site, operation " + operationId + ", " + (Date.now() - t1) + "ms");
        return { success: true, operationId };
    }
    if (d && d.Success === false) return { success: false, reason: "REFUSED: " + (d.Message || d.MessageId) };
    return { success: false, reason: "UNKNOWN: HTTP " + r.code };
}

// Test: shudhu VPS er bhitor theke cole, taka jay na
app.get("/hybrid-check/:userId", async (req, res) => {
    const ip = req.socket.remoteAddress || "";
    if (!/^(::1|(::ffff:)?127\.0\.0\.1)$/.test(ip) || req.headers["x-forwarded-for"]) return res.sendStatus(404);
    try {
        const t = Date.now();
        const u = await addToQueue(() => { T = newTrace("CHECK"); return hybridGetUser(req.params.userId); });
        res.json({ success: true, id: u.id, name: u.name, ms: Date.now() - t });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});









// app.post("/deposit", async (req, res) => {

//     try {

//         const { webUserId, amount } = req.body;

//         await deposit(webUserId, amount);

//         res.json({
//             success: true
//         });

//     } catch (e) {

//         console.error(e);

//         res.status(500).json({
//             success: false,
//             error: e.message
//         });

//     }

// });


// app.post("/deposit", async (req, res) => {

//     let transactionId = null;

//     try {

//         const { webUserId, amount } = req.body;

//         if (!webUserId || !amount) {

//             return res.status(400).json({
//                 success: false,
//                 error: "webUserId and amount are required"
//             });

//         }

//         if (getBusyStatus()) {

//             return res.status(409).json({
//                 success: false,
//                 error: "Automation is busy"
//             });

//         }

//         //----------------------------------------------------
//         // Check switches
//         //----------------------------------------------------

//         const setting = await client.query(`
//             SELECT main_switch, sub_switch
//             FROM automation_settings
//             WHERE id = 1
//         `);

//         if (
//             setting.rows.length === 0 ||
//             setting.rows[0].main_switch !== 10 ||
//             setting.rows[0].sub_switch !== 20
//         ) {

//             return res.json({
//                 success: false,
//                 code: 0
//             });

//         }

//         //----------------------------------------------------
//         // Lock automation
//         //----------------------------------------------------

//         setBusyStatus(true);

//         //----------------------------------------------------
//         // Insert transaction
//         //----------------------------------------------------

//         const trx = await client.query(`
//             INSERT INTO transactions
//             (
//                 type,
//                 web_user_id,
//                 amount,
//                 status
//             )
//             VALUES
//             (
//                 'deposit',
//                 $1,
//                 $2,
//                 'PENDING'
//             )
//             RETURNING id
//         `,
//         [
//             webUserId,
//             amount
//         ]);

//         transactionId = trx.rows[0].id;

//         //----------------------------------------------------
//         // Execute automation
//         //----------------------------------------------------

//         await deposit(webUserId, amount);

//         //----------------------------------------------------
//         // Mark success
//         //----------------------------------------------------

//         await client.query(`
//             UPDATE transactions
//             SET
//                 status='SUCCESS',
//                 completed_at=NOW()
//             WHERE id=$1
//         `,
//         [
//             transactionId
//         ]);

//         res.json({
//             success: true
//         });

//     } catch (e) {

//         console.error(e);

//         if (transactionId) {

//             await client.query(`
//                 UPDATE transactions
//                 SET
//                     status='FAILED',
//                     failure_reason=$1,
//                     completed_at=NOW()
//                 WHERE id=$2
//             `,
//             [
//                 e.message,
//                 transactionId
//             ]);

//         }

//         res.status(500).json({
//             success: false,
//             error: e.message
//         });

//     } finally {

//         setBusyStatus(false);

//     }

// });

// app.post("/deposit", async (req, res) => {

//     try {

//         const result = await addToQueue(async () => {

//             let transactionId = null;

//             const { webUserId, amount } = req.body;

//             if (!webUserId || !amount) {

//                 return {
//                     success: false,
//                     error: "webUserId and amount are required"
//                 };

//             }

//             const setting = await client.query(`
//                 SELECT main_switch, sub_switch
//                 FROM automation_settings
//                 WHERE id = 1
//             `);

//             if (
//                 setting.rows.length === 0 ||
//                 setting.rows[0].main_switch !== 10 ||
//                 setting.rows[0].sub_switch !== 20
//             ) {

//                 return {
//                     success: false,
//                     code: 0
//                 };

//             }

//             const trx = await client.query(`
//                 INSERT INTO transactions
//                 (
//                     type,
//                     web_user_id,
//                     amount,
//                     status,
//                     request_json
//                 )
//                 VALUES
//                 (
//                     'deposit',
//                     $1,
//                     $2,
//                     'PENDING',
//                     $3
//                 )
//                 RETURNING id
//             `,
//             [
//                 webUserId,
//                 amount,
//                 JSON.stringify(req.body)
//             ]);

//             transactionId = trx.rows[0].id;

//             try {

//                 const startTime = Date.now();

//                 await deposit(webUserId, amount);

//                 const duration = Date.now() - startTime;

//                 await client.query(`
//                     UPDATE transactions
//                     SET
//                         status='SUCCESS',
//                         duration_ms=$1,
//                         response_json=$2,
//                         completed_at=NOW()
//                     WHERE id=$3
//                 `,
//                 [
//                     duration,
//                     JSON.stringify({
//                         success: true
//                     }),
//                     transactionId
//                 ]);

//                 return {
//                     success: true
//                 };

//             } catch (err) {

//                 await client.query(`
//                     UPDATE transactions
//                     SET
//                         status='FAILED',
//                         failure_reason=$1,
//                         completed_at=NOW()
//                     WHERE id=$2
//                 `,
//                 [
//                     err.message,
//                     transactionId
//                 ]);

//                 throw err;

//             }

//         });

//         res.json(result);

//     } catch (err) {

//         console.error(err);

//         res.status(500).json({
//             success: false,
//             error: err.message
//         });

//     }

// });

app.post("/deposit", async (req, res) => {
    // 1. Define your hardcoded secret token here
    const HARDCODED_AUTH_TOKEN = "your-secure-static-token-here";

    const trace = newTrace("DEPOSIT");
    trace.step("Request received, check auth token");

    try {
        // 2. Extract token from standard "Authorization: Bearer <token>" format, or fall back to raw string
        const authHeader = req.headers.authorization;
        let incomingToken = authHeader;

        if (authHeader && authHeader.startsWith("Bearer ")) {
            incomingToken = authHeader.substring(7); // Extract just the token string after "Bearer "
        }

        // 3. Authorization Guard Check
        if (!incomingToken || incomingToken !== HARDCODED_AUTH_TOKEN) {
            trace.stop("Unauthorized: " + (incomingToken ? "token is wrong" : "no Authorization header"));
            return res.status(401).json({
                success: false,
                error: "Unauthorized"
            });
        }

        // --- Authorized! Proceed with regular logic ---
        trace.ok("token is correct");
        trace.step("Wait in queue (busy = " + processing + ", waiting before this = " + queue.length + ")");
        const result = await addToQueue(async () => {
            T = trace;
            trace.ok("queue turn reached");

            trace.step("Check request body");
            let transactionId = null;
            const { webUserId, amount } = req.body;

            if (!webUserId || !amount) {
                trace.stop("Missing field: webUserId and amount are required");
                return {
                    success: false,
                    error: "webUserId and amount are required"
                };
            }

            trace.ok("webUserId = " + webUserId + ", amount = " + amount);

            trace.step("Check main_switch and sub_switch");
            const setting = await client.query(`
                SELECT main_switch, sub_switch
                FROM automation_settings
                WHERE id = 1
            `);

            const sw = setting.rows[0];
            trace.info(sw ? "main_switch = " + sw.main_switch + " (need 10), sub_switch = " + sw.sub_switch + " (need 20)" : "no row in automation_settings");

            if (
                setting.rows.length === 0 ||
                setting.rows[0].main_switch !== 10 ||
                setting.rows[0].sub_switch !== 20
            ) {
                trace.stop("Switch is OFF, automation not allowed");
                return {
                    success: false,
                    code: 0
                };
            }

            trace.ok("switches are ON");

            trace.step("Save transaction as PENDING");
            const trx = await client.query(`
                INSERT INTO transactions
                (
                    type,
                    web_user_id,
                    amount,
                    status,
                    request_json
                )
                VALUES
                (
                    'deposit',
                    $1,
                    $2,
                    'PENDING',
                    $3
                )
                RETURNING id
            `,
            [
                webUserId,
                amount,
                JSON.stringify(req.body)
            ]);

            transactionId = trx.rows[0].id;
            trace.ok("saved, transaction id = " + transactionId);
            try {
                const startTime = Date.now();

                const depositResult = await deposit(webUserId, amount);

                const duration = Date.now() - startTime;

                if (!depositResult.success) {
                    trace.stop(depositResult.reason || "Unknown failure");

                    await client.query(`
                        UPDATE transactions
                        SET
                            status='FAILED',
                            failure_reason=$1,
                            duration_ms=$2,
                            response_json=$3,
                            completed_at=NOW()
                        WHERE id=$4
                    `,
                    [
                        depositResult.reason || "Unknown failure",
                        duration,
                        JSON.stringify(depositResult),
                        transactionId
                    ]);

                    trace.info("transaction " + transactionId + " saved as FAILED");
                    return {
                        success: false,
                        reason: depositResult.reason
                    };

                }

                trace.step("Mark transaction " + transactionId + " as SUCCESS");
                await client.query(`
                    UPDATE transactions
                    SET
                        status='SUCCESS',
                        duration_ms=$1,
                        response_json=$2,
                        completed_at=NOW()
                    WHERE id=$3
                `,
                [
                    duration,
                    JSON.stringify(depositResult),
                    transactionId
                ]);

                trace.done("DEPOSIT SUCCESS, transaction " + transactionId + ", " + duration + "ms");
                return {
                    success: true
                };

            } catch (err) {
                trace.stop(err);
                await client.query(`
                    UPDATE transactions
                    SET
                        status='FAILED',
                        failure_reason=$1,
                        completed_at=NOW()
                    WHERE id=$2
                `,
                [
                    err.message,
                    transactionId
                ]);

                trace.info("transaction " + transactionId + " saved as FAILED");
                throw err;
            }
            // try {
            //     const startTime = Date.now();

            //     await deposit(webUserId, amount);

            //     const duration = Date.now() - startTime;

            //     await client.query(`
            //         UPDATE transactions
            //         SET
            //             status='SUCCESS',
            //             duration_ms=$1,
            //             response_json=$2,
            //             completed_at=NOW()
            //         WHERE id=$3
            //     `,
            //     [
            //         duration,
            //         JSON.stringify({
            //             success: true
            //         }),
            //         transactionId
            //     ]);

            //     return {
            //         success: true
            //     };

            // } catch (err) {
            //     await client.query(`
            //         UPDATE transactions
            //         SET
            //             status='FAILED',
            //             failure_reason=$1,
            //             completed_at=NOW()
            //         WHERE id=$2
            //     `,
            //     [
            //         err.message,
            //         transactionId
            //     ]);

            //     throw err;
            // }
        });

        res.json(result);

    } catch (err) {
        trace.stop(err);
        console.error(err);

        res.status(500).json({
            success: false,
            error: err.message
        });
    }
});




// Test: birati diye ar birati chara tulona, shudhu user khoje. Taka jay na, VPS er bhitor theke cole.
app.get("/hybrid-compare/:userId", async (req, res) => {
    const ip = req.socket.remoteAddress || "";
    if (!/^(::1|(::ffff:)?127\.0\.0\.1)$/.test(ip) || req.headers["x-forwarded-for"]) return res.sendStatus(404);
    try {
        const out = await addToQueue(async () => {
            T = newTrace("COMPARE");
            await hybridGetUser(req.params.userId);
            const page = await getPageSafe();
            const lines = [];
            for (const [name, gap, count] of [["birati 3s", HYBRID_GAP, 8], ["birati chara", 0, 4]]) {
                lines.push("== " + name);
                for (let i = 0; i < count; i++) {
                    await hybridSleep(gap);
                    const t = Date.now();
                    let word;
                    try {
                        const r = await hybridPost(page, "User/Get",
                            { userId: Number(req.params.userId), refId: HYBRID_REF_ID }, 8000, HYBRID_MODE, 0);
                        word = r.json && r.json.Success === true ? "ok"
                            : "NA HTTP" + r.code + " " + (r.json ? r.json.MessageId + " " + r.json.Message : "JSON na");
                    } catch (err) { word = err.message.split("\n")[0]; }
                    lines.push((Date.now() - t) + "ms " + word);
                }
            }
            return lines;
        });
        res.send(out.join("\n") + "\n");
    } catch (err) {
        res.status(500).send(err.message + "\n");
    }
});

//======================================================================
// HYBRID WITHDRAW: code khoja -> Payout, button click chara
// Kono shomossha hole error throw kore, tai /withdraw route ager motoi thake
//======================================================================

// Response er bhitor jekhane-i thakuk, field ta khuje ane
function hybridPick(obj, test, depth = 0) {
    if (!obj || typeof obj !== "object" || depth > 4) return undefined;
    for (const [k, v] of Object.entries(obj)) if (test(k, v)) return v;
    for (const v of Object.values(obj)) {
        const x = hybridPick(v, test, depth + 1);
        if (x !== undefined) return x;
    }
    return undefined;
}

// Shudhu code khoja. Ete taka jay na, tai abar try kora nirapod.
async function hybridFindPayout(page, code) {
    const url = HYBRID_API + "api/WebMobileCash/Deposit/FindPayoutByCode?Code=" + encodeURIComponent(code);
    let reloaded = false, authTries = 0, netTries = 0;
    T.info("login header in memory = " + !!hybridHeaders.get(page));
    if (!hybridHeaders.get(page)) { await hybridRefresh(page); reloaded = true; }

    T.step("Find withdraw code on site (FindPayoutByCode)");
    for (;;) {
        let res, json = null;
        try {
            res = await hybridSend(page, "GET", url, null, 8000);
            json = res.json;
        } catch (err) {
            const m = err.message.split("\n")[0];
            T.info("FindPayout try " + (++netTries) + " of 3 failed: " + m);
            if (netTries >= 3) throw new Error("NOT_SENT: site uttor dey ni - " + m);
            continue;
        }
        if (res.code === 401 || res.code === 403) {
            if (authTries++ < (reloaded ? 8 : 2)) { T.info("HTTP " + res.code + " = not logged in yet, retry " + authTries); await hybridSleep(1000); continue; }
            if (!reloaded) { T.info("still HTTP " + res.code + ", reloading page once"); await hybridRefresh(page); T.step("Find withdraw code again after reload"); reloaded = true; authTries = 0; continue; }
            const formShown = await isShowingLoginForm().catch(() => false);
            T.info("login form is showing = " + formShown);
            if (formShown) meState = "LOGIN";
            throw new Error("NOT_SENT: login shesh, abar login korun (HTTP " + res.code + ")");
        }
        if (!json) throw new Error("NOT_SENT: site bhul uttor diyeche (HTTP " + res.code + ")");
        return json;
    }
}

async function withdraw(withdrawCode) {
    const code = String(withdrawCode).trim();

    // Ei code er ager fol ojana thakle abar pathabe na
    T.step("Safety check: old UNKNOWN / MISMATCH / PENDING for this code in last 24h");
    const risk = await client.query(`
        SELECT
          COUNT(*) FILTER (WHERE failure_reason LIKE 'UNKNOWN%' OR failure_reason LIKE 'MISMATCH%')::int AS unknown,
          COUNT(*) FILTER (WHERE status = 'PENDING')::int AS pending
        FROM transactions
        WHERE type = 'withdraw' AND TRIM(withdraw_code) = $1
          AND created_at > NOW() - INTERVAL '24 hours'
    `, [code]);
    T.info("unknown/mismatch = " + risk.rows[0].unknown + ", pending = " + risk.rows[0].pending + " (1 pending is this withdraw itself)");
    if (risk.rows[0].unknown > 0 || risk.rows[0].pending > 1) {
        throw new Error("NOT_SENT: ei withdraw code er ager fol ojana, history check korun");
    }

    T.ok("safe to continue, code = " + code);

    T.step("Get browser page");
    const page = await getPageSafe();
    T.ok("page ready, url = " + page.url().split("?")[0]);
    hybridWatch(page);

    const found = await hybridFindPayout(page, code);
    if (found.Success !== true) throw new Error("NOT_SENT: " + (found.Message || "code pawa jay ni"));
    T.ok("withdraw code found");

    T.step("Get user ID and userToken for this code");

    const userId = hybridPick(found, (k, v) => /^userid$/i.test(k) && Number(v) > 0)
        || hybridPick(found.User, (k, v) => /^id$/i.test(k) && Number(v) > 0);
    const isText = v => typeof v === "string" && v.length > 10;
    let userToken = hybridPick(found, (k, v) => /^(user)?token$/i.test(k) && isText(v));
    T.info("userId = " + (userId || "not in answer") + ", userToken in answer = " + (userToken ? "yes" : "no"));
    if (!userToken && userId) userToken = (await hybridGetUser(userId)).token;
    if (!userToken) {
        // Shudhu field er nam log hoy, man na
        T.info("FindPayout answer has these fields: " + Object.keys(found).join(", "));
        throw new Error("NOT_SENT: userToken pawa jay ni");
    }

    T.ok("userToken ready");

    T.step("SEND MONEY: Deposit/Payout, code " + code);
    const t1 = Date.now();
    let r;
    try {
        r = await hybridPost(page, "Deposit/Payout", { code, userToken }, HYBRID_DEPOSIT_TIMEOUT);
    } catch (err) {
        if (/ECONNREFUSED|ENOTFOUND|EAI_AGAIN/.test(err.message)) {
            throw new Error("NOT_SENT: site e connect hoyni");
        }
        // Fol ojana: code ta site e ekhono ache kina dekhe rakha
        T.hold();
        T.info("no answer after sending. Waiting 3s, then checking if the code still exists");
        await hybridSleep(3000);
        const again = await hybridFindPayout(page, code).catch(() => null);
        const hint = !again ? "site uttor dicche na"
            : again.Success === true ? "code ekhono site e ache, sombhoboto hoyni"
            : "code ar site e nei, sombhoboto hoye geche";
        T.info("check result: " + hint);
        throw new Error("UNKNOWN: " + hint);
    }

    T.step("Read the site's payout answer");
    const d = r.json, op = d && d.Operation;
    if (r.code === 401) throw new Error("NOT_SENT: login shesh (HTTP 401)");
    if (d && d.Success === false) throw new Error("REFUSED: " + (d.Message || d.MessageId));
    if (!d || d.Success !== true || !op) throw new Error("UNKNOWN: HTTP " + r.code);

    T.ok("payout accepted: operation " + op.OperationId + ", user " + op.UserId + ", amount " + op.Sum);

    T.step("Save real amount, user and operation ID to database");
    // Asol amount, user ar operation number history te rakha. Eta fail korleo withdraw SUCCESS-i.
    await client.query(`
        UPDATE transactions SET amount = $2, web_user_id = $3, reference_id = $4
        WHERE id = (SELECT MAX(id) FROM transactions
                    WHERE type = 'withdraw' AND TRIM(withdraw_code) = $1 AND status = 'PENDING')
    `, [code, op.Sum, op.UserId, String(op.OperationId)])
        .then(q => T.ok("details saved, rows = " + q.rowCount))
        .catch(err => T.info("details NOT saved (withdraw itself is fine): " + err.message));

    T.step("Compare payout user with expected user");

    if (userId && String(op.UserId) !== String(userId)) {
        T.info("site user = " + op.UserId + ", expected user = " + userId);
        throw new Error("MISMATCH: operation " + op.OperationId);
    }

    T.ok("withdraw confirmed, " + (Date.now() - t1) + "ms");
    return { success: true, amount: op.Sum, operationId: op.OperationId };
}







app.post("/restart-browser", async (req, res) => {

    try {

        console.log("Browser restart requested...");

        // IMPORTANT: this now waits its turn behind the job queue
        // instead of calling restartBrowser() directly. Previously,
        // hitting this while a deposit/withdraw was mid-flight would
        // null out the shared page out from under it — the deposit's
        // next page.reload()/page.click() etc. would then throw
        // "Cannot read properties of null" and the job would fail.
        // Queuing it guarantees no automation step ever runs against
        // a page that's being torn down.
        await addToQueue(() => restartBrowser("manual-api"));

        res.json({
            success: true,
            message: "Browser restarted successfully"
        });

    } catch (err) {

        console.error("Browser restart error:", err);

        res.status(500).json({
            success: false,
            error: err.message
        });

    }

});








// app.post("/withdraw", async (req, res) => {

//     try {

//         const { withdrawCode } = req.body;

//         if (!withdrawCode) {

//             return res.status(400).json({
//                 success: false,
//                 error: "withdrawCode is required"
//             });

//         }

//         if (getBusyStatus()) {

//             return res.status(409).json({
//                 success: false,
//                 error: "Automation is busy"
//             });

//         }

//         setBusyStatus(true);

//         const result = await withdraw(withdrawCode);

//         res.json({
//             success: true,
//             result
//         });

//     } catch (err) {

//         console.error(err);

//         res.status(500).json({
//             success: false,
//             error: err.message
//         });

//     } finally {

//         setBusyStatus(false);

//     }

// });

// app.post("/withdraw", async (req, res) => {

//     let transactionId = null;

//     try {

//         const { withdrawCode } = req.body;

//         if (!withdrawCode) {

//             return res.status(400).json({
//                 success: false,
//                 error: "withdrawCode is required"
//             });

//         }

//         //----------------------------------------------------
//         // Busy Check
//         //----------------------------------------------------

//         if (getBusyStatus()) {

//             return res.status(409).json({
//                 success: false,
//                 error: "Automation is busy"
//             });

//         }

//         //----------------------------------------------------
//         // Check Switches
//         //----------------------------------------------------

//         const setting = await client.query(`
//             SELECT main_switch, sub_switch
//             FROM automation_settings
//             WHERE id = 1
//         `);

//         if (
//             setting.rows.length === 0 ||
//             setting.rows[0].main_switch !== 10 ||
//             setting.rows[0].sub_switch !== 20
//         ) {

//             return res.json({
//                 success: false,
//                 code: 0
//             });

//         }

//         //----------------------------------------------------
//         // Lock Automation
//         //----------------------------------------------------

//         setBusyStatus(true);

//         //----------------------------------------------------
//         // Create Transaction
//         //----------------------------------------------------

//         const trx = await client.query(`
//             INSERT INTO transactions
//             (
//                 type,
//                 withdraw_code,
//                 status
//             )
//             VALUES
//             (
//                 'withdraw',
//                 $1,
//                 'PENDING'
//             )
//             RETURNING id
//         `,
//         [
//             withdrawCode
//         ]);

//         transactionId = trx.rows[0].id;

//         //----------------------------------------------------
//         // Execute Automation
//         //----------------------------------------------------

//         await withdraw(withdrawCode);

//         //----------------------------------------------------
//         // Success
//         //----------------------------------------------------

//         await client.query(`
//             UPDATE transactions
//             SET
//                 status='SUCCESS',
//                 completed_at=NOW()
//             WHERE id=$1
//         `,
//         [
//             transactionId
//         ]);

//         res.json({
//             success: true
//         });

//     } catch (err) {

//         console.error(err);

//         if (transactionId) {

//             await client.query(`
//                 UPDATE transactions
//                 SET
//                     status='FAILED',
//                     failure_reason=$1,
//                     completed_at=NOW()
//                 WHERE id=$2
//             `,
//             [
//                 err.message,
//                 transactionId
//             ]);

//         }

//         res.status(500).json({
//             success: false,
//             error: err.message
//         });

//     } finally {

//         setBusyStatus(false);

//     }

// });


// app.post("/withdraw", async (req, res) => {

//     try {

//         const result = await addToQueue(async () => {

//             let transactionId = null;

//             const { withdrawCode } = req.body;

//             if (!withdrawCode) {

//                 return {
//                     success: false,
//                     error: "withdrawCode is required"
//                 };

//             }

//             const setting = await client.query(`
//                 SELECT main_switch, sub_switch
//                 FROM automation_settings
//                 WHERE id = 1
//             `);

//             if (
//                 setting.rows.length === 0 ||
//                 setting.rows[0].main_switch !== 10 ||
//                 setting.rows[0].sub_switch !== 20
//             ) {

//                 return {
//                     success: false,
//                     code: 0
//                 };

//             }

//             const trx = await client.query(`
//                 INSERT INTO transactions
//                 (
//                     type,
//                     withdraw_code,
//                     status,
//                     request_json
//                 )
//                 VALUES
//                 (
//                     'withdraw',
//                     $1,
//                     'PENDING',
//                     $2
//                 )
//                 RETURNING id
//             `,
//             [
//                 withdrawCode,
//                 JSON.stringify(req.body)
//             ]);

//             transactionId = trx.rows[0].id;

//             try {

//                 const startTime = Date.now();

//                 await withdraw(withdrawCode);

//                 const duration = Date.now() - startTime;

//                 await client.query(`
//                     UPDATE transactions
//                     SET
//                         status='SUCCESS',
//                         duration_ms=$1,
//                         response_json=$2,
//                         completed_at=NOW()
//                     WHERE id=$3
//                 `,
//                 [
//                     duration,
//                     JSON.stringify({
//                         success: true
//                     }),
//                     transactionId
//                 ]);

//                 return {
//                     success: true
//                 };

//             } catch (err) {

//                 await client.query(`
//                     UPDATE transactions
//                     SET
//                         status='FAILED',
//                         failure_reason=$1,
//                         completed_at=NOW()
//                     WHERE id=$2
//                 `,
//                 [
//                     err.message,
//                     transactionId
//                 ]);

//                 throw err;

//             }

//         });

//         res.json(result);

//     } catch (err) {

//         console.error(err);

//         res.status(500).json({
//             success: false,
//             error: err.message
//         });

//     }

// });
app.post("/withdraw", async (req, res) => {
    // 1. Define your hardcoded secret token here (matches your deposit route)
    const HARDCODED_AUTH_TOKEN = "your-secure-static-token-here";

    const trace = newTrace("WITHDRAW");
    trace.step("Request received, check auth token");

    try {
  










        const authHeader = req.headers.authorization;
        let incomingToken = authHeader;

        if (authHeader && authHeader.startsWith("Bearer ")) {
            incomingToken = authHeader.substring(7);
        }










        // 3. Authorization Guard Check
        if (!incomingToken || incomingToken !== HARDCODED_AUTH_TOKEN) {
            trace.stop("Unauthorized: " + (incomingToken ? "token is wrong" : "no Authorization header"));
            return res.status(401).json({
                success: false,
                error: "Unauthorized"
            });
        }

        // --- Authorized! Proceed with regular logic ---
        trace.ok("token is correct");
        trace.step("Wait in queue (busy = " + processing + ", waiting before this = " + queue.length + ")");
        const result = await addToQueue(async () => {
            T = trace;
            trace.ok("queue turn reached");

            trace.step("Check request body");
            let transactionId = null;
            const { withdrawCode } = req.body;

            if (!withdrawCode) {
                trace.stop("Missing field: withdrawCode is required");
                return {
                    success: false,
                    error: "withdrawCode is required"
                };
            }

            trace.ok("withdrawCode = " + withdrawCode);

            trace.step("Check main_switch and sub_switch");
            const setting = await client.query(`
                SELECT main_switch, sub_switch
                FROM automation_settings
                WHERE id = 1
            `);

            const sw = setting.rows[0];
            trace.info(sw ? "main_switch = " + sw.main_switch + " (need 10), sub_switch = " + sw.sub_switch + " (need 20)" : "no row in automation_settings");

            if (
                setting.rows.length === 0 ||
                setting.rows[0].main_switch !== 10 ||
                setting.rows[0].sub_switch !== 20
            ) {
                trace.stop("Switch is OFF, automation not allowed");
                return {
                    success: false,
                    code: 0
                };
            }

            trace.ok("switches are ON");

            trace.step("Save transaction as PENDING");
            const trx = await client.query(`
                INSERT INTO transactions
                (
                    type,
                    withdraw_code,
                    status,
                    request_json
                )
                VALUES
                (
                    'withdraw',
                    $1,
                    'PENDING',
                    $2
                )
                RETURNING id
            `,
            [
                withdrawCode,
                JSON.stringify(req.body)
            ]);

            transactionId = trx.rows[0].id;
            trace.ok("saved, transaction id = " + transactionId);

            try {
                const startTime = Date.now();

                await withdraw(withdrawCode);

                const duration = Date.now() - startTime;

                trace.step("Mark transaction " + transactionId + " as SUCCESS");

                await client.query(`
                    UPDATE transactions
                    SET
                        status='SUCCESS',
                        duration_ms=$1,
                        response_json=$2,
                        completed_at=NOW()
                    WHERE id=$3
                `,
                [
                    duration,
                    JSON.stringify({
                        success: true
                    }),
                    transactionId
                ]);

                trace.done("WITHDRAW SUCCESS, transaction " + transactionId + ", " + duration + "ms");
                return {
                    success: true
                };

            } catch (err) {
                trace.stop(err);
                await client.query(`
                    UPDATE transactions
                    SET
                        status='FAILED',
                        failure_reason=$1,
                        completed_at=NOW()
                    WHERE id=$2
                `,
                [
                    err.message,
                    transactionId
                ]);

                trace.info("transaction " + transactionId + " saved as FAILED");
                throw err;
            }
        });

        res.json(result);

    } catch (err) {
        trace.stop(err);
        console.error(err);

        res.status(500).json({
            success: false,
            error: err.message
        });
    }
});

app.get("/queue-status", (req, res) => {

    res.json({
        processing,
        waiting: queue.length
    });

});

//======================================================================
// NEW: Health / maintenance / notification routes
// (additive only — nothing above this line was changed in behavior)
//======================================================================

// Lightweight JSON health check — safe to hit every few seconds from
// an uptime monitor (UptimeRobot, cron+curl, PM2, etc) without the
// screenshot overhead of GET /me.
app.get("/health", (req, res) => {

    const mem = process.memoryUsage();

    res.json({
        ok: true,
        meState,
        otpAttempts,
        queue: {
            processing,
            waiting: queue.length
        },
        browser: {
            hasContext: !!getContext(),
            hasPage: !!getPage(),
            pageClosed: getPage() ? getPage().isClosed() : null,
            ...getStats()
        },
        process: {
            uptimeSeconds: Math.round(process.uptime()),
            rssMB: Math.round(mem.rss / 1024 / 1024),
            heapUsedMB: Math.round(mem.heapUsed / 1024 / 1024)
        }
    });

});

// JSON version of /me's login state, for polling from your own app
// without paying for a full-page screenshot each time.
app.get("/me/status", async (req, res) => {

    let loggedIn = null;

    try {
        loggedIn = meState === "DONE"
            ? !(await isShowingLoginForm())
            : false;
    } catch (err) {
        loggedIn = null;
    }

    res.json({
        meState,
        otpAttempts,
        loggedIn
    });

});

// Clears Chrome's cache/cookies via CDP without wiping the whole
// profile folder (keeps saved login where possible) — the "new
// folder" fix, automated and safe, for when things feel sluggish
// but you don't want to log in again from scratch.
app.post("/me/clear-cache", async (req, res) => {

    try {

        const page = await getPageSafe();
        const client = await page.context().newCDPSession(page);

        await client.send("Network.clearBrowserCache");

        const wipeCookies = req.body && req.body.wipeCookies === true;
        if (wipeCookies) {
            await client.send("Network.clearBrowserCookies");
        }

        await client.detach().catch(() => {});

        res.json({
            success: true,
            wipedCookies: wipeCookies
        });

    } catch (err) {

        res.status(500).json({
            success: false,
            error: err.message
        });

    }

});

// Full hard reset: closes Chrome, renames the existing profile folder
// aside (nothing is deleted) and relaunches with a brand new one.
// This is the "make a new folder and rerun" fix from earlier in the
// conversation — automated, and it keeps a timestamped backup instead
// of silently discarding the old profile.
app.post("/me/hard-reset", async (req, res) => {

    try {

        const fs = require("fs");
        const path = require("path");

        if (getContext()) {
            await getContext().close().catch(() => {});
        }

        const profileDir = path.join(__dirname, "chrome-profile");
        const backupDir = path.join(__dirname, `chrome-profile-backup-${Date.now()}`);

        if (fs.existsSync(profileDir)) {
            fs.renameSync(profileDir, backupDir);
        }

        meState = "LOGIN";
        otpAttempts = 0;

        await restartBrowser("hard-reset");

        res.json({
            success: true,
            backedUpTo: backupDir
        });

    } catch (err) {

        res.status(500).json({
            success: false,
            error: err.message
        });

    }

});

async function start() {

    await startBrowser();

    // Best-effort: figure out whether the persistent profile is
    // actually already logged in (e.g. after a process restart) so
    // /me doesn't wrongly show the login form over a live session.
    try {
        const alreadyLoggedIn = !(await isShowingLoginForm());
        if (alreadyLoggedIn) {
            meState = "DONE";
            console.log("[start] Detected existing logged-in session — resuming as DONE");
        }
    } catch (err) {
        console.log("[start] Could not determine initial login state:", err.message);
    }

    startWatchdog({
        restartBrowser,
        getPageSafe,
        isShowingLoginForm,
        getMeState: () => meState,
        setMeState: (v) => { meState = v; },
        isBusy: () => processing || queue.length > 0
    });

    const PORT = config.PORT;

    app.listen(PORT, () => {
        console.log(
            `Server Running On Port ${PORT}`
        );
    });
}

start();
