package com.novachat.companion

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

class MainActivity : AppCompatActivity() {

    private val defaultWebUrl = "http://192.168.1.81:5173"
    private val defaultApiUrl = "http://192.168.1.81:4000"
    private var pollerJob: Job? = null
    private lateinit var webView: WebView
    private lateinit var statusLabel: TextView
    private var fileUploadCallback: ValueCallback<Array<Uri>>? = null

    private val fileChooserLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            val data = result.data
            val uris = WebChromeClient.FileChooserParams.parseResult(result.resultCode, data)
            fileUploadCallback?.onReceiveValue(uris)
            fileUploadCallback = null
        }

    private val permissionLauncher =
        registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { _ -> }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        requestRuntimePermissions()

        webView = findViewById(R.id.webView)
        statusLabel = findViewById(R.id.statusLabel)
        val pairBtn: Button = findViewById(R.id.pairBridgeBtn)

        webView.settings.javaScriptEnabled = true
        webView.settings.domStorageEnabled = true
        webView.settings.mediaPlaybackRequiresUserGesture = false
        webView.settings.allowFileAccess = true

        webView.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                request.grant(request.resources)
            }

            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>,
                fileChooserParams: FileChooserParams
            ): Boolean {
                fileUploadCallback?.onReceiveValue(null)
                fileUploadCallback = filePathCallback
                return try {
                    fileChooserLauncher.launch(fileChooserParams.createIntent())
                    true
                } catch (_: Exception) {
                    fileUploadCallback = null
                    false
                }
            }
        }

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val url = request.url.toString()
                val baseHost = Uri.parse(getBaseWebUrl()).host
                if (Uri.parse(url).host == baseHost) return false
                startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                return true
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) webView.goBack() else finish()
            }
        })

        pairBtn.setOnClickListener { showPairDialog() }

        val prefs = getSharedPreferences("novachat", MODE_PRIVATE)
        val savedToken = prefs.getString("deviceToken", null)
        val savedApi = prefs.getString("apiUrl", defaultApiUrl) ?: defaultApiUrl
        if (!savedToken.isNullOrBlank()) {
            startBridge(savedApi, savedToken)
        }

        val initialUrl = buildLaunchUrl(intent)
        webView.loadUrl(initialUrl)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        val shared = extractSharedText(intent)
        if (!shared.isNullOrBlank()) {
            webView.loadUrl("${getBaseWebUrl()}/?prefill=${URLEncoder.encode(shared, "UTF-8")}")
        }
    }

    private fun getBaseWebUrl(): String {
        val prefs = getSharedPreferences("novachat", MODE_PRIVATE)
        return prefs.getString("webUrl", defaultWebUrl) ?: defaultWebUrl
    }

    private fun extractSharedText(intent: Intent?): String? {
        if (intent?.action == Intent.ACTION_SEND && intent.type == "text/plain") {
            return intent.getStringExtra(Intent.EXTRA_TEXT)
        }
        return null
    }

    private fun buildLaunchUrl(intent: Intent?): String {
        val base = getBaseWebUrl()
        val shared = extractSharedText(intent)
        return if (!shared.isNullOrBlank()) {
            "$base/?prefill=${URLEncoder.encode(shared, "UTF-8")}"
        } else {
            base
        }
    }

    private fun requestRuntimePermissions() {
        val needed = mutableListOf(Manifest.permission.RECORD_AUDIO)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            needed.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        val missing = needed.filter {
            ContextCompat.checkSelfPermission(this, it) != PackageManager.PERMISSION_GRANTED
        }
        if (missing.isNotEmpty()) {
            permissionLauncher.launch(missing.toTypedArray())
        }
    }

    private fun showPairDialog() {
        val prefs = getSharedPreferences("novachat", MODE_PRIVATE)
        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(48, 24, 48, 8)
        }
        val webInput = EditText(this).apply {
            hint = "Web App URL"
            setText(prefs.getString("webUrl", defaultWebUrl))
        }
        val apiInput = EditText(this).apply {
            hint = "API URL"
            setText(prefs.getString("apiUrl", defaultApiUrl))
        }
        val codeInput = EditText(this).apply { hint = "6-digit Pairing Code (optional if already paired)" }
        container.addView(webInput)
        container.addView(apiInput)
        container.addView(codeInput)

        AlertDialog.Builder(this)
            .setTitle("Connect & Pair NovaChat")
            .setMessage("Enter your PC URL (Wi-Fi or Tunnel) and 6-digit code from NovaChat → Phone:")
            .setView(container)
            .setPositiveButton("Save & Pair") { _, _ ->
                val webUrl = webInput.text.toString().trim().trimEnd('/')
                val apiUrl = apiInput.text.toString().trim().trimEnd('/')
                val code = codeInput.text.toString().trim()
                prefs.edit().putString("webUrl", webUrl).putString("apiUrl", apiUrl).apply()
                webView.loadUrl(webUrl)
                if (code.isNotEmpty()) {
                    pairDevice(apiUrl, code)
                }
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    private fun pairDevice(apiUrl: String, code: String) {
        CoroutineScope(Dispatchers.IO).launch {
            try {
                val conn = (URL("$apiUrl/api/phone/pair").openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    doOutput = true
                    setRequestProperty("Content-Type", "application/json")
                }
                val payload = JSONObject()
                    .put("code", code)
                    .put("deviceName", "${Build.MANUFACTURER} ${Build.MODEL}")
                    .put("platform", "android")
                conn.outputStream.use { it.write(payload.toString().toByteArray()) }
                val res = JSONObject(conn.inputStream.bufferedReader().use { it.readText() })
                val token = res.getString("deviceToken")

                getSharedPreferences("novachat", MODE_PRIVATE).edit()
                    .putString("apiUrl", apiUrl)
                    .putString("deviceToken", token)
                    .apply()

                withContext(Dispatchers.Main) {
                    Toast.makeText(this@MainActivity, "Android Bridge Paired!", Toast.LENGTH_SHORT).show()
                    startBridge(apiUrl, token)
                }
            } catch (e: Exception) {
                withContext(Dispatchers.Main) {
                    Toast.makeText(this@MainActivity, "Pairing failed: ${e.message}", Toast.LENGTH_LONG).show()
                }
            }
        }
    }

    private fun startBridge(apiUrl: String, token: String) {
        pollerJob?.cancel()
        statusLabel.text = "NovaChat Bridge: Connected"
        pollerJob = CoroutineScope(Dispatchers.Main).launch {
            BridgePoller(applicationContext, apiUrl, token).runLoop()
        }
    }

    override fun onDestroy() {
        pollerJob?.cancel()
        super.onDestroy()
    }
}
