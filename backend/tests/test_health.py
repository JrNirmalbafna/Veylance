def test_health_endpoint(client):
    res = client.get("/api/v1/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["ml_weights_loaded"] is False
    assert body["integrations"]["database"].endswith(":connected")
    assert "qdrant" in body["integrations"]
