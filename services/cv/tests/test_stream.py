"""Резолвер веб-камер: разбор страниц без сети."""
from nuqta_cv.stream import Source, earthcam, ffmpeg_header_args, generic_m3u8, resolve_source, skyline, youtube_id


def test_youtube_id_from_links_and_escaped_html():
    assert youtube_id("https://www.youtube.com/watch?v=qneJUIWMlzQ") == "qneJUIWMlzQ"
    assert youtube_id("https://youtu.be/SH63YaIWyK0?t=3") == "SH63YaIWyK0"
    assert youtube_id('"https:\\u002F\\u002Fwww.youtube.com\\u002Fwatch?v=5ooiCHRoP18",') == "5ooiCHRoP18"
    assert youtube_id('<iframe src="https://www.youtube-nocookie.com/embed/abcdefghijk?x=1">') == "abcdefghijk"
    assert youtube_id("https://example.com/cam") is None


def test_skyline_page_gives_hd_auth_hls_with_referer():
    src = skyline("https://www.skylinewebcams.com/en/webcam/x.html", "source:'livee.m3u8?a=0keqoqrtbedcc3dl7qihgvssu2',")
    assert src == Source("https://hd-auth.skylinewebcams.com/live.m3u8?a=0keqoqrtbedcc3dl7qihgvssu2",
                         {"Referer": "https://www.skylinewebcams.com/"}, "skylinewebcams")
    assert skyline("https://other.com/", "livee.m3u8?a=1") is None


def test_earthcam_takes_first_cam_stream_from_json():
    html = ('{"html5_streamingdomain":"https:\\/\\/videos-3.earthcam.com","html5_streampath":"\\/fecnetwork\\/28925.flv\\/playlist.m3u8?t=AB%2F&td=1"},'
            '{"html5_streamingdomain":"https:\\/\\/videos-3.earthcam.com","html5_streampath":"\\/fecnetwork\\/9974.flv\\/playlist.m3u8?t=X"}')
    src = earthcam("https://www.earthcam.com/usa/newyork/timessquare/?cam=tsrobo1", html)
    assert src.url == "https://videos-3.earthcam.com/fecnetwork/28925.flv/playlist.m3u8?t=AB%2F&td=1"


def test_generic_m3u8_protocol_relative_and_entities():
    src = generic_m3u8("https://cams.example/p", '<video src="//cdn.example/live/cam.m3u8?a=1&amp;b=2">')
    assert src.url == "https://cdn.example/live/cam.m3u8?a=1&b=2" and src.headers == {"Referer": "https://cams.example/p"}


def test_direct_sources_pass_through_and_headers_for_ffmpeg():
    assert resolve_source("rtsp://10.0.0.5/stream1") == Source("rtsp://10.0.0.5/stream1")
    assert ffmpeg_header_args({}) == []
    assert ffmpeg_header_args({"Referer": "https://a/", "Accept": "x"}) == ["-headers", "Referer: https://a/\r\n"]
