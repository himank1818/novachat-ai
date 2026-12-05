#!/data/data/com.termux/files/usr/bin/bash
# NovaChat AI — Android Termux Command & Telemetry Bridge (Same Wi-Fi or Remote Tunnel)
# Requires Termux + Termux:API app + `pkg install curl jq termux-api`

set -euo pipefail

SERVER_URL="${1:-http://192.168.1.81:4000}"
TOKEN_FILE="$HOME/.novachat_device_token"

if [ ! -f "$TOKEN_FILE" ]; then
  read -rp "Enter 6-digit pairing code from NovaChat Phone modal: " PAIR_CODE
  read -rp "Device name [My Android Phone]: " DEV_NAME
  DEV_NAME="${DEV_NAME:-My Android Phone}"

  PAIR_RESP=$(curl -sS -X POST "$SERVER_URL/api/phone/pair" \
    -H "Content-Type: application/json" \
    -d "{\"code\":\"$PAIR_CODE\",\"deviceName\":\"$DEV_NAME\",\"platform\":\"android\"}")

  DEVICE_TOKEN=$(echo "$PAIR_RESP" | jq -r '.deviceToken // empty')
  if [ -z "$DEVICE_TOKEN" ]; then
    echo "Pairing failed: $PAIR_RESP"
    exit 1
  fi
  echo "$DEVICE_TOKEN" > "$TOKEN_FILE"
  chmod 600 "$TOKEN_FILE"
  echo "Paired successfully!"
fi

DEVICE_TOKEN=$(cat "$TOKEN_FILE")
echo "Listening for NovaChat phone commands from $SERVER_URL ..."

ack_cmd() {
  local cmd_id="$1"
  local status="$2"
  local msg="$3"
  curl -sS -X POST "$SERVER_URL/api/phone/commands/$cmd_id/ack" \
    -H "Content-Type: application/json" \
    -H "X-Device-Token: $DEVICE_TOKEN" \
    -d "{\"status\":\"$status\",\"resultMessage\":\"$msg\"}" > /dev/null
}

push_telemetry() {
  local bat_json pct charging notifs
  bat_json=$(termux-battery-status 2>/dev/null || echo '{}')
  pct=$(echo "$bat_json" | jq -r '.percentage // empty')
  charging=$(echo "$bat_json" | jq -r 'if .status == "CHARGING" or .plugged != "UNPLUGGED" then "true" else "false" end' 2>/dev/null || echo "false")
  notifs=$(termux-notification-list 2>/dev/null | jq '[.[0:5][] | {title: (.title // .packageName // "Notification"), content: (.content // "")}]' 2>/dev/null || echo '[]')

  if [ -n "$pct" ]; then
    curl -sS -X POST "$SERVER_URL/api/phone/telemetry" \
      -H "Content-Type: application/json" \
      -H "X-Device-Token: $DEVICE_TOKEN" \
      -d "{\"batteryPct\":$pct,\"isCharging\":$charging,\"notifications\":$notifs}" > /dev/null || true
  fi
}

run_single_action() {
  local action="$1"
  local params="$2"

  case "$action" in
    make_call)
      NUM=$(echo "$params" | jq -r '.phoneNumber // empty')
      if [ -n "$NUM" ]; then
        termux-telephony-call "$NUM" || am start -a android.intent.action.DIAL -d "tel:$NUM"
      else
        return 1
      fi
      ;;
    send_sms)
      NUM=$(echo "$params" | jq -r '.phoneNumber // empty')
      TEXT=$(echo "$params" | jq -r '.message // empty')
      if [ -n "$NUM" ] && [ -n "$TEXT" ]; then
        termux-sms-send -n "$NUM" "$TEXT"
      else
        return 1
      fi
      ;;
    send_whatsapp)
      NUM=$(echo "$params" | jq -r '.phoneNumber // empty' | sed 's/[^0-9]//g')
      TEXT=$(echo "$params" | jq -r '.message // ""')
      ENC=$(printf '%s' "$TEXT" | jq -sRr @uri)
      am start -a android.intent.action.VIEW -d "https://wa.me/$NUM?text=$ENC"
      ;;
    open_app)
      PKG=$(echo "$params" | jq -r '.packageName // empty')
      [ -n "$PKG" ] && monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 > /dev/null 2>&1
      ;;
    set_alarm)
      HR=$(echo "$params" | jq -r '.hour')
      MN=$(echo "$params" | jq -r '.minute')
      LBL=$(echo "$params" | jq -r '.label // "NovaChat Alarm"')
      am start -a android.intent.action.SET_ALARM \
        --ei android.intent.extra.alarm.HOUR "$HR" \
        --ei android.intent.extra.alarm.MINUTES "$MN" \
        --es android.intent.extra.alarm.MESSAGE "$LBL"
      ;;
    set_timer)
      SEC=$(echo "$params" | jq -r '.durationSeconds')
      LBL=$(echo "$params" | jq -r '.label // "NovaChat Timer"')
      am start -a android.intent.action.SET_TIMER \
        --ei android.intent.extra.alarm.LENGTH "$SEC" \
        --es android.intent.extra.alarm.MESSAGE "$LBL"
      ;;
    open_maps)
      Q=$(echo "$params" | jq -r '.query' | jq -sRr @uri)
      am start -a android.intent.action.VIEW -d "geo:0,0?q=$Q"
      ;;
    toggle_setting)
      SETTING=$(echo "$params" | jq -r '.setting')
      VAL=$(echo "$params" | jq -r '.value')
      case "$SETTING" in
        flashlight)
          [ "$VAL" = "on" ] && termux-torch on || termux-torch off
          ;;
        wifi)
          [ "$VAL" = "on" ] && termux-wifi-enable true || termux-wifi-enable false
          ;;
        volume)
          CUR=$(termux-volume | jq -r '.[] | select(.stream=="music") | .volume')
          [ "$VAL" = "up" ] && termux-volume music $((CUR + 2)) || termux-volume music $((CUR > 2 ? CUR - 2 : 0))
          ;;
        *)
          am start -a android.settings.SETTINGS
          ;;
      esac
      ;;
    notify)
      TITLE=$(echo "$params" | jq -r '.title // "NovaChat"')
      BODY=$(echo "$params" | jq -r '.content // ""')
      termux-notification --title "$TITLE" --content "$BODY" || true
      ;;
    *)
      return 1
      ;;
  esac
}

TICK=0
while true; do
  if [ $((TICK % 5)) -eq 0 ]; then
    push_telemetry
  fi
  TICK=$((TICK + 1))

  POLL=$(curl -sS -H "X-Device-Token: $DEVICE_TOKEN" "$SERVER_URL/api/phone/poll" || true)
  COUNT=$(echo "$POLL" | jq '.commands | length' 2>/dev/null || echo 0)

  if [ "$COUNT" -gt 0 ]; then
    for i in $(seq 0 $((COUNT - 1))); do
      CMD_ID=$(echo "$POLL" | jq -r ".commands[$i].id")
      ACTION=$(echo "$POLL" | jq -r ".commands[$i].action")
      PARAMS=$(echo "$POLL" | jq -c ".commands[$i].params")

      echo "[NovaChat] Executing: $ACTION $PARAMS"
      STATUS="completed"
      MSG="Executed $ACTION"

      if [ "$ACTION" = "routine" ]; then
        STEPS_LEN=$(echo "$PARAMS" | jq '.steps | length' 2>/dev/null || echo 0)
        for s in $(seq 0 $((STEPS_LEN - 1))); do
          S_ACT=$(echo "$PARAMS" | jq -r ".steps[$s].action")
          S_PAR=$(echo "$PARAMS" | jq -c ".steps[$s].params")
          run_single_action "$S_ACT" "$S_PAR" || STATUS="failed"
          sleep 1
        done
      else
        run_single_action "$ACTION" "$PARAMS" || { STATUS="failed"; MSG="Failed $ACTION"; }
      fi

      ack_cmd "$CMD_ID" "$STATUS" "$MSG"
    done
  fi
  sleep 2
done
