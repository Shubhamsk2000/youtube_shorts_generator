"""New project dialog: the video type decides whether a facecam layout is used; options land in layout.json."""
import json

from shorts import server
from shorts.config import Config, with_job_layout, with_job_select
from shorts.stages import download
from shorts.stages.select import _context
from shorts.models import VideoMeta

from test_studio_api import _client, _job_dir, ws  # noqa: F401  (fixture)


def _info(**kw):
    return {"id": "abc", "title": "A video", "extractor_key": "Youtube", **kw}


def test_guess_video_type():
    assert download.guess_video_type(_info(categories=["Gaming"])) == "gameplay"
    assert download.guess_video_type(_info(title="Minecraft but every block is TNT")) == "gameplay"
    assert download.guess_video_type(_info(title="Lex Fridman Podcast #412")) == "podcast"
    assert download.guess_video_type(_info(title="$1 vs $1,000,000 Hotel Room!", categories=["Entertainment"])) \
        == "talking"
    assert download.guess_video_type(_info(title="Something")) == "other"


def test_only_gameplay_gets_a_facecam_layout():
    cfg = Config()
    talking = server._options_file(server.JobOptions(video_type="talking"), cfg)
    assert talking["screen_layout"] == "track" and talking["video_type"] == "talking"
    podcast = server._options_file(server.JobOptions(video_type="podcast", screen_layout="split"), cfg)
    assert podcast["screen_layout"] == "track"  # a cam layout is ignored on non-gameplay videos
    game = server._options_file(server.JobOptions(video_type="gameplay", screen_layout="split"), cfg)
    assert game["screen_layout"] == "split"
    assert server._options_file(server.JobOptions(video_type="gameplay"), cfg)["screen_layout"] == cfg.reframe.screen_layout
    assert server._options_file(server.JobOptions(), cfg) == {}  # no choice: the Settings defaults, as before


def test_options_apply_to_reframe_and_select(tmp_path):
    cfg = Config()
    opts = server._options_file(server.JobOptions(video_type="podcast", clip_length="short", max_clips=8,
                                                  background="tweet"), cfg)
    (tmp_path / "layout.json").write_text(json.dumps(opts))
    rc = with_job_layout(cfg, tmp_path).reframe
    assert (rc.screen_layout, rc.background) == ("track", "tweet")
    sc = with_job_select(cfg, tmp_path).select
    assert (sc.min_clip_s, sc.max_clip_s, sc.max_clips) == (15.0, 35.0, 8)
    assert "podcast" in sc.video_kind
    meta = VideoMeta(id="v", title="t", file="s.mp4", duration=60, width=1920, height=1080, fps=30.0)
    assert _context(meta, None, sc)[1].startswith("Kind of video: a podcast")
    assert _context(meta, None, cfg.select) == ("", "")  # no type: the prompt is unchanged


def test_layout_panel_keeps_the_video_type(ws):  # noqa: F811
    d = _job_dir(ws)
    (d / "layout.json").write_text(json.dumps({"video_type": "talking", "screen_layout": "track", "max_clips": 5}))
    c, _ = _client()
    jobs = c.get("/api/shorts/jobs").json()
    assert jobs and jobs[0]["id"] == "vid1"
    assert c.get("/api/shorts/jobs/vid1/layout").json()["video_type"] == "talking"
    r = c.put("/api/shorts/jobs/vid1/layout", json={"screen_layout": "pip", "cam_size": None, "background": "blur",
                                                    "smart_layout": True})
    assert r.status_code == 200 and r.json()["video_type"] == "talking"
    saved = json.loads((d / "layout.json").read_text())
    assert (saved["screen_layout"], saved["video_type"], saved["max_clips"]) == ("pip", "talking", 5)


def test_probe_reports_details_and_an_existing_project(ws, monkeypatch):  # noqa: F811
    _job_dir(ws, "vid1")
    info = _info(id="vid1", title="Fortnite but I can only use pistols", channel="Some Streamer", duration=1200,
                 thumbnail="https://i.ytimg.com/vi/vid1/hq.jpg", view_count=1000)
    monkeypatch.setattr(download, "probe", lambda url, cfg: info)
    c, _ = _client()
    r = c.get("/api/shorts/probe", params={"url": "https://youtu.be/vid1"})
    assert r.status_code == 200
    body = r.json()
    assert (body["title"], body["channel"], body["suggested_type"]) == (info["title"], "Some Streamer", "gameplay")
    assert body["job"]["id"] == "vid1"
    assert c.get("/api/shorts/probe", params={"url": "not a link"}).status_code == 422
