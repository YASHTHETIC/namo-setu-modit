

def test_healthz(client):
    response = client.get("/api/v1/healthz")

    assert response.status_code == 200
    body = response.json()
    assert "status" in body
    assert "dependencies" in body


def test_unknown_route_error_shape(client):
    # Starlette-level 404s (raised outside routing) must still return the
    # standard {detail, code} contract — regression guard for the
    # StarletteHTTPException handler in core/exceptions.py.
    response = client.get("/api/v1/this-route-does-not-exist")
    assert response.status_code == 404
    body = response.json()
    assert body["detail"]
    assert body["code"] == "HTTP_ERROR"


def test_wrong_method_error_shape_and_allow_header(client):
    # Wrong-method 405 must keep the Allow header AND the code field.
    response = client.delete("/api/v1/healthz")
    assert response.status_code == 405
    assert "allow" in response.headers
    assert response.json()["code"] == "HTTP_ERROR"
